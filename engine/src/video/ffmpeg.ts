/**
 * Running ffmpeg and ffprobe, on files on disk. Every segment comes out with the same encoder settings
 * and an exact number of frames, so they join without encoding again and without drifting from the
 * audio. `signal` stops the program, as when the activity is cancelled.
 */
import { execFile } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { promisify } from "node:util";
import { safe } from "@xhire/common";
import { z } from "zod";

import { HEIGHT, LOGO, LOGO_WIDTH, MUTED, WIDTH } from "@/video/marks";
import { FPS, type Span } from "@/video/timeline";

/** Runs a program, resolving with what it printed once it exits. */
const execFileAsync = promisify(execFile);

/**
 * The most ffprobe may print, in bytes, past Node's 1 MiB default: an hour of audio is 180,000
 * packets of some 10 bytes each, 1.8 MB.
 */
const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;

/** ffprobe refusing a file exits with a number; ENOENT and an abort have a string code. */
const RefusalSchema = z.object({ code: z.number() });

/** How quiet counts as silence, in dB. Mixed with the interviewer's voice, so both must be quiet. */
const SILENCE_DB = -40;

/** How long a silence must last to show the muted mic, in seconds: past a pause in speech. */
const MIN_SILENCE_SECONDS = 5;

/** A silence as ffmpeg prints it. */
const SILENCE = /silence_start: ([\d.]+)[\s\S]*?silence_end: ([\d.]+)/gu;

/** How far the logo sits from the picture's top left corner, in pixels. */
const MARGIN = 20;

/** The gap between the logo and the muted mic, in pixels. */
const MARK_GAP = 10;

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

/**
 * When each packet of a one-track file was written, in seconds into it, in order; none for a file
 * ffprobe refuses. Any other failure is thrown.
 */
export async function readPacketTimes(file: string, signal: AbortSignal): Promise<number[]> {
	const probed = await safe(
		execFileAsync(
			"ffprobe",
			["-v", "error", "-show_entries", "packet=pts_time", "-of", "csv=p=0", file],
			{ signal, maxBuffer: MAX_OUTPUT_BYTES },
		),
	);
	if (probed.errored() && RefusalSchema.safeParse(probed.error()).success) return [];

	/** One time a line; a packet ffprobe gives no time for prints N/A, and is left out. */
	return probed
		.unwrap()
		.stdout.split("\n")
		.filter((line) => line !== "")
		.map(Number)
		.filter(Number.isFinite)
		.toSorted((a, b) => a - b);
}

/**
 * Where a file is silent, in seconds into it; none for a file ffmpeg refuses. A silence running to the
 * file's end has no end printed, and is left out:
 *   silence_start: 19.1 … silence_end: 28.6 → { from: 19.1, to: 28.6 }
 */
export async function readSilences(file: string, signal: AbortSignal): Promise<Span[]> {
	const probed = await safe(
		execFileAsync(
			"ffmpeg",
			[
				"-i",
				file,
				"-af",
				`silencedetect=n=${SILENCE_DB}dB:d=${MIN_SILENCE_SECONDS}`,
				"-f",
				"null",
				"-",
			],
			{ signal, maxBuffer: MAX_OUTPUT_BYTES },
		),
	);
	if (probed.errored() && RefusalSchema.safeParse(probed.error()).success) return [];
	return [...probed.unwrap().stderr.matchAll(SILENCE)].map(([, from, to]) => ({
		from: Number(from),
		to: Number(to),
	}));
}

/**
 * Draws an SVG as a PNG in `folder`, with rsvg-convert, as not every ffmpeg can read SVG (Homebrew's
 * cannot), and gives the PNG's path:
 *   { svg: "/app/assets/video/logo.svg", folder: "/tmp/video-1" } → "/tmp/video-1/logo.png"
 */
async function drawPng({
	svg,
	folder,
	signal,
}: {
	svg: string;
	folder: string;
	signal: AbortSignal;
}): Promise<string> {
	const png = join(folder, `${basename(svg, ".svg")}.png`);
	await execFileAsync("rsvg-convert", [svg, "-o", png], { signal });
	return png;
}

/**
 * The arguments that read the picture: the camera from where the segment starts, or the slate,
 * drawn as a PNG next to the output and looped:
 *   { file: "camera.webm", from: 22 }, 168 frames → -ss 22 -t 7 -i camera.webm (168 ÷ 24 = 7 s)
 *   { file: "slate.svg", from: null }             → -loop 1 -i slate.png
 */
async function readPicture({
	picture,
	frames,
	folder,
	signal,
}: {
	picture: { file: string; from: number | null };
	frames: number;
	folder: string;
	signal: AbortSignal;
}): Promise<string[]> {
	if (picture.from !== null)
		return ["-ss", String(picture.from), "-t", String(frames / FPS), "-i", picture.file];
	const still = await drawPng({ svg: picture.file, folder, signal });
	return ["-loop", "1", "-i", still];
}

/**
 * Encodes exactly `frames` frames of the picture, the logo in its top left corner and the muted mic
 * beside it wherever it is muted. The marks load inside the filters, drawn as PNGs from their files
 * in engine/assets/video/, not as inputs of their own, so every frame has them: a camera changing
 * size rebuilds the filters, and an input would lag behind:
 *   { file: "camera.webm", from: 22 }, 168 frames → 168 ÷ 24 = 7 s of the camera from 22 s
 *   { file: "slate.svg", from: null }             → the still, for as many frames
 */
export async function encodeSegment({
	picture,
	muted,
	frames,
	output,
	signal,
}: {
	picture: { file: string; from: number | null };
	muted: readonly Span[];
	frames: number;
	output: string;
	signal: AbortSignal;
}): Promise<void> {
	/** The PNGs go next to the output, in its temporary folder, as the assets may be read-only. */
	const folder = dirname(output);
	const [input, logo, icon] = await Promise.all([
		readPicture({ picture, frames, folder, signal }),
		drawPng({ svg: LOGO, folder, signal }),
		drawPng({ svg: MUTED, folder, signal }),
	]);

	/** Picture, then logo, then the muted mic, shown only where it is muted. */
	const enable = [0, ...muted.map((span) => `between(t,${span.from},${span.to})`)].join("+");
	const filter = [
		`movie=${logo}[logo]`,
		`movie=${icon}[icon]`,
		`[0:v]${FIT}[base]`,
		`[base][logo]overlay=${MARGIN}:${MARGIN}[branded]`,
		`[branded][icon]overlay=${MARGIN + LOGO_WIDTH + MARK_GAP}:${MARGIN}:enable='${enable}'[out]`,
	].join(";");

	await ffmpeg(
		[
			...input,
			"-filter_complex",
			filter,
			"-map",
			"[out]",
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
