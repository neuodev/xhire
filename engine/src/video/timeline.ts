/**
 * The plan of an interview's final video, worked out from when each recording's packets were written,
 * with no I/O. The video keeps only what has both a picture and sound, its parts side by side: what
 * the time between two calls or a camera-off pause holds is left out. Each segment is cut from a
 * camera and an audio file at the same moment, for the same length, so they stay in sync.
 *
 *   audio   0 s ─────────────── 60 s      rejoin      0 s ─── 30 s
 *   camera  0 s ─── 20 s   22 s ─ 60 s                0 s ─── 30 s
 *   final   20 s, then 38 s, then 30 s
 */
import { z } from "zod";

/** The frames a second of the final video holds. */
export const FPS = 24;

/** A second, in ms. */
const SECOND_MS = 1_000;

/**
 * The longest silence between two packets of one part, in ms: past it, the camera was off or the
 * connection dropped. Ordinary stalls in real calls reach 730 ms; toggling the camera, 2,000 ms.
 */
const MAX_STALL_MS = 1_000;

/** The longest one segment runs, in seconds: a container lives 15 minutes, and 5 render well inside. */
const MAX_SEGMENT_SECONDS = 300;

/**
 * The most frames one segment holds, 300 s × 24 = 7,200, so a long part is rendered in pieces, and a
 * container stopping loses only the piece it was on.
 */
const MAX_SEGMENT_FRAMES = MAX_SEGMENT_SECONDS * FPS;

/**
 * A recording's key, ending in its track and when Egress started it (agents/src/recording.ts):
 *   …/audio-20261017153012345.ogg
 *   …/camera-TR_VC3nmXd6-20261017153012345.webm
 */
const RECORDING = /\/(audio|camera)-(?:[^/]+-)?(\d{17})\.\w+$/u;

/** The parts of a recording's start: year, month, day, hours, minutes, seconds, milliseconds. */
const START = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{3})$/u;

/** A recording in the bucket. */
export type Recording = {
	/** Its key. */
	key: string;
	/** What it holds. */
	track: "audio" | "camera";
	/** When it started, in ms since the epoch. */
	start: number;
};

/** A recording, with what ffprobe read of it. */
export type Probed = Recording & {
	/** When each of its packets was written, in seconds into it, in order. */
	packets: number[];
};

/** Where a segment is cut from. */
const SourceSchema = z.strictObject({
	/** The file's key. */
	key: z.string().min(1),
	/** How far into it, in seconds from its first packet. */
	from: z.number().nonnegative(),
});

/** One piece of the final video. */
const SegmentSchema = z.strictObject({
	/** Where its picture is cut from. */
	camera: SourceSchema,
	/** Where its sound is cut from. */
	audio: SourceSchema,
	/** Its length, in frames at FPS; its audio is cut to the same: frames ÷ FPS seconds. */
	frames: z.number().int().positive(),
});

/** See SegmentSchema. */
export type Segment = z.infer<typeof SegmentSchema>;

/** The final video's segments, in order. */
export const TimelineSchema = z.array(SegmentSchema);

/** See TimelineSchema. */
export type Timeline = z.infer<typeof TimelineSchema>;

/** An unbroken stretch of one recording, its times in ms since the epoch. */
type Run = {
	/** The recording's key. */
	key: string;
	/** The recording's first packet's time, which ffmpeg counts from. */
	zero: number;
	/** The stretch's start. */
	from: number;
	/** The stretch's end. */
	to: number;
};

/**
 * The recording a key names; null for any other file of the interview's folder:
 *   …/audio-20261017153012345.ogg → { track: "audio", start: 2026-10-17 15:30:12.345 UTC }
 *   …/transcript-RM_9kFi.json     → null
 */
export function parseRecording(key: string): Recording | null {
	const match = RECORDING.exec(key);
	if (match === null) return null;
	const [, track, start] = match;
	if ((track !== "audio" && track !== "camera") || start === undefined) return null;
	return { key, track, start: Date.parse(start.replace(START, "$1-$2-$3T$4:$5:$6.$7Z")) };
}

/**
 * The final video's segments: every moment both a camera and the audio were recording.
 *   audio from 15:30:12.345, camera from 15:30:12.361, each for 60 s
 *   → 59.984 s × 24 = 1,439.6 → 1,440 frames, the audio cut from 0.016 s and the camera from 0 s
 */
export function buildTimeline(recordings: readonly Probed[]): Timeline {
	const audios = listRuns(recordings, "audio");
	const cameras = listRuns(recordings, "camera");
	return cameras.flatMap((camera) => audios.flatMap((audio) => cutSegments(camera, audio)));
}

/**
 * The track's unbroken stretches in time order, none overlapping: where two overlap, as when a
 * restarted agent starts a new audio file while the last still runs, the later one takes over.
 *   12:00:00 to 12:01:00, and 12:00:50 to 12:02:00 → 12:00:00 to 12:00:50, and 12:00:50 to 12:02:00
 */
function listRuns(recordings: readonly Probed[], track: Recording["track"]): Run[] {
	const runs = recordings
		.filter((recording) => recording.track === track)
		.flatMap(splitAtStalls)
		.toSorted((a, b) => a.from - b.from);

	/** Each run ends where the next begins, and one left with no length goes. */
	return runs
		.map((run, index) => ({ ...run, to: Math.min(run.to, runs.at(index + 1)?.from ?? run.to) }))
		.filter((run) => run.to > run.from);
}

/**
 * A recording's packets, split wherever they stop for longer than MAX_STALL_MS:
 *   start 12:00:00, packets at 0, 0.5, 1 and 4 s → 12:00:00 to 12:00:01, and 12:00:04 alone
 */
function splitAtStalls({ key, start, packets }: Probed): Run[] {
	/** Each packet's time, and the first's, with none in a recording ffprobe could not read. */
	const times = packets.map((packet) => start + packet * SECOND_MS);
	const zero = times.at(0);
	if (zero === undefined) return [];

	/** A packet close enough to the last run's end extends it; any other starts a new run. */
	const runs: Run[] = [];
	for (const time of times) {
		const last = runs.at(-1);
		if (last !== undefined && time - last.to <= MAX_STALL_MS) last.to = time;
		else runs.push({ key, zero, from: time, to: time });
	}
	return runs;
}

/**
 * The segments of the moments a camera and an audio stretch share, at most MAX_SEGMENT_FRAMES each;
 * none when they share too little for a frame:
 *   600 s → 14,400 frames → 7,200 from the shared start, then 7,200 from 300 s later
 */
function cutSegments(camera: Run, audio: Run): Segment[] {
	/** What the two share, in frames: 20,000 ms × 24 ÷ 1,000 = 480. */
	const from = Math.max(camera.from, audio.from);
	const to = Math.min(camera.to, audio.to);
	const frames = Math.round(((to - from) * FPS) / SECOND_MS);
	if (frames <= 0) return [];

	/**
	 * Each piece starts where the frames before it end, and counts into each file from its first packet:
	 *   the third piece of a part: 2 × 7,200 frames ÷ 24 = 600 s after the part's start
	 */
	return Array.from({ length: Math.ceil(frames / MAX_SEGMENT_FRAMES) }, (_, index) => {
		const done = index * MAX_SEGMENT_FRAMES;
		const at = from + (done * SECOND_MS) / FPS;
		return {
			camera: { key: camera.key, from: (at - camera.zero) / SECOND_MS },
			audio: { key: audio.key, from: (at - audio.zero) / SECOND_MS },
			frames: Math.min(MAX_SEGMENT_FRAMES, frames - done),
		};
	});
}
