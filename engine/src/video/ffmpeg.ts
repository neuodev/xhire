/**
 * Running ffmpeg and ffprobe, on files on disk. Every segment comes out with the same encoder settings
 * and an exact number of frames, so they join without encoding again and without drifting from the
 * audio. `signal` stops the program, as when the activity is cancelled.
 */
import { execFile } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { promisify } from "node:util";

import { FPS } from "@/video/timeline";

/** Runs a program, resolving with what it printed once it exits. */
const execFileAsync = promisify(execFile);

/**
 * The most ffprobe may print, in bytes, past Node's 1 MiB default: an hour of audio is 180,000
 * packets of some 10 bytes each, 1.8 MB.
 */
const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;

/** The final video's width, in pixels. */
const WIDTH = 1280;

/** The final video's height, in pixels. */
const HEIGHT = 720;

/** How much the picture may lose: x264's constant rate factor, where 0 is lossless and 51 the worst. */
const QUALITY = 26;

/** The bitrate the picture is held to: a talking head stays well under. */
const MAX_BITRATE = "1M";

/** The buffer that bitrate is held over. */
const BUFFER_SIZE = "2M";

/** The H.264 level, which every browser plays at 720p. */
const LEVEL = "3.1";

/** How often a keyframe comes, in seconds, so a viewer can seek. */
const KEYFRAME_SECONDS = 2;

/** The ticks of the video's clock per frame, a whole number so every frame's time is exact. */
const TICKS_PER_FRAME = 512;

/** The audio's bitrate, plenty for two voices. */
const AUDIO_BITRATE = "96k";

/**
 * Scales any camera to one size, as a camera climbs from 320x180 to 1280x720 within a file, and
 * repeats the last frame when a segment's packets end before its frames do.
 */
const FIT = `scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=decrease,pad=${WIDTH}:${HEIGHT}:(ow-iw)/2:(oh-ih)/2,tpad=stop=-1:stop_mode=clone`;

/**
 * The constant frame rate is set at the output, not with the fps filter: a change of size rebuilds
 * the filters, which restarts that filter and lets frames from after a gap slip in. No B-frames keep
 * the joins even.
 */
const ENCODER = [
	"-an",
	"-fps_mode",
	"cfr",
	"-r",
	String(FPS),
	"-c:v",
	"libx264",
	"-preset",
	"veryfast",
	"-crf",
	String(QUALITY),
	"-maxrate",
	MAX_BITRATE,
	"-bufsize",
	BUFFER_SIZE,
	"-pix_fmt",
	"yuv420p",
	"-profile:v",
	"main",
	"-level",
	LEVEL,
	"-bf",
	"0",
	"-g",
	String(KEYFRAME_SECONDS * FPS),
	"-sc_threshold",
	"0",
	"-video_track_timescale",
	String(TICKS_PER_FRAME * FPS),
];

/** Runs ffmpeg below everything else on the container, so the worker goes on answering Temporal. */
async function ffmpeg(args: string[], signal: AbortSignal): Promise<void> {
	await execFileAsync("nice", ["ffmpeg", "-v", "error", "-y", ...args], { signal });
}

/** When each packet of a one-track file was written, in seconds into it, in order. */
export async function readPacketTimes(file: string, signal: AbortSignal): Promise<number[]> {
	const probed = await execFileAsync(
		"ffprobe",
		["-v", "error", "-show_entries", "packet=pts_time", "-of", "csv=p=0", file],
		{ signal, maxBuffer: MAX_OUTPUT_BYTES },
	);

	/** One time a line; a packet ffprobe gives no time for prints N/A, and is left out. */
	return probed.stdout
		.split("\n")
		.filter((line) => line !== "")
		.map(Number)
		.filter(Number.isFinite)
		.toSorted((a, b) => a - b);
}

/**
 * Encodes exactly `frames` frames of the camera, `from` seconds into it:
 *   168 frames ÷ 24 = 7 s read from the camera
 */
export async function encodeSegment({
	input,
	from,
	frames,
	output,
	signal,
}: {
	input: string;
	from: number;
	frames: number;
	output: string;
	signal: AbortSignal;
}): Promise<void> {
	const seconds = frames / FPS;
	await ffmpeg(
		[
			"-ss",
			String(from),
			"-t",
			String(seconds),
			"-i",
			input,
			"-vf",
			FIT,
			"-frames:v",
			String(frames),
			...ENCODER,
			output,
		],
		signal,
	);
}

/**
 * Cuts each slice from its file to the sample, and encodes them as one track:
 *   [{ input: "a.ogg", from: 2, seconds: 5 }, { input: "b.ogg", from: 0, seconds: 3 }]
 *   → [0:a]atrim=start=2:duration=5,asetpts=N/SR/TB[s0];
 *     [1:a]atrim=start=0:duration=3,asetpts=N/SR/TB[s1];[s0][s1]concat=n=2:v=0:a=1[out]
 */
export async function encodeAudio({
	slices,
	output,
	signal,
}: {
	slices: readonly { input: string; from: number; seconds: number }[];
	output: string;
	signal: AbortSignal;
}): Promise<void> {
	/** Each file once, however many slices come from it, as a call's audio runs across a pause. */
	const inputs = [...new Set(slices.map((slice) => slice.input))];

	/** The filter that cuts every slice and joins them, as above. */
	const cuts = slices.map(
		(slice, index) =>
			`[${inputs.indexOf(slice.input)}:a]atrim=start=${slice.from}:duration=${slice.seconds},asetpts=N/SR/TB[s${index}]`,
	);
	const labels = slices.map((_, index) => `[s${index}]`).join("");
	const filter = `${cuts.join(";")};${labels}concat=n=${slices.length}:v=0:a=1[out]`;

	await ffmpeg(
		[
			...inputs.flatMap((input) => ["-i", input]),
			"-filter_complex",
			filter,
			"-map",
			"[out]",
			"-c:a",
			"aac",
			"-b:a",
			AUDIO_BITRATE,
			output,
		],
		signal,
	);
}

/** Joins the segments and the audio without encoding again, ready to play as it downloads. */
export async function joinVideo({
	segments,
	audio,
	output,
	signal,
}: {
	segments: readonly string[];
	audio: string;
	output: string;
	signal: AbortSignal;
}): Promise<void> {
	/** The list of files ffmpeg's concat reads: a line each, `file '/tmp/video-1/segment-0000.mp4'`. */
	const list = `${output}.txt`;
	await writeFile(list, segments.map((segment) => `file '${segment}'\n`).join(""));

	await ffmpeg(
		[
			"-f",
			"concat",
			"-safe",
			"0",
			"-i",
			list,
			"-i",
			audio,
			"-map",
			"0:v",
			"-map",
			"1:a",
			"-c",
			"copy",
			"-movflags",
			"+faststart",
			output,
		],
		signal,
	);
}
