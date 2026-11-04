/**
 * The activities that build an interview's final video, each one step of the application workflow,
 * each writing one object under a key the interview's folder fixes, so a retry overwrites what the
 * last attempt wrote. They pass keys, never media; the media goes through a temporary folder, deleted
 * after each.
 *
 *   planVideo → renderSegment, for each segment → renderAudio → composeVideo
 */
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { ApplicationFailure, Context, log } from "@temporalio/activity";
import { type InterviewId, safe, storage } from "@xhire/common";
import { models } from "@xhire/db/node";

import { downloadObject, getObject, listKeys, putObject } from "@/clients/r2";
import { encodeAudio, encodeSegment, joinVideo, readPacketTimes } from "@/video/ffmpeg";
import {
	buildTimeline,
	FPS,
	type Probed,
	parseRecording,
	type Recording,
	type Timeline,
	TimelineSchema,
} from "@/video/timeline";

/** How often a running activity tells Temporal it is alive, in ms. */
const HEARTBEAT_MS = 10_000;

/** The timeline's content type. */
const JSON_TYPE = "application/json";

/** The content type of a segment and of the final video. */
const VIDEO_TYPE = "video/mp4";

/** The content type of the joined audio. */
const AUDIO_TYPE = "audio/mp4";

/** Turns the timeline into the bytes stored. */
const encoder = new TextEncoder();

/** What the next activities work from. */
export type VideoPlan = {
	/** The interview's folder. */
	folder: string;
	/** How many segments to render. */
	segments: number;
};

/** What the activities' work runs in. */
type Workspace = {
	/** A temporary folder. */
	folder: string;
	/** What cancels the activity. */
	signal: AbortSignal;
};

/**
 * Runs `use` in a temporary folder deleted whatever happens, as `withBundle` does, telling Temporal
 * the activity is alive all the while:
 *   await withWorkspace(async (workspace) => encodeSegment({ …, signal: workspace.signal }))
 */
async function withWorkspace<T>(use: (workspace: Workspace) => Promise<T>): Promise<T> {
	const context = Context.current();
	const folder = await mkdtemp(join(tmpdir(), "video-"));
	const beat = setInterval(() => context.heartbeat(), HEARTBEAT_MS);

	/** Used before the folder goes, a failure rethrown after it has. */
	const result = await safe(() => use({ folder, signal: context.cancellationSignal }));
	clearInterval(beat);
	await rm(folder, { recursive: true, force: true });
	return result.unwrap();
}

/** Where an object is kept in a workspace's folder: …/video/audio.m4a → <folder>/audio.m4a */
function buildLocalPath(key: string, folder: string): string {
	return join(folder, basename(key));
}

/** Downloads the object into the workspace, and gives its file. */
async function downloadToWorkspace(key: string, { folder, signal }: Workspace): Promise<string> {
	const file = buildLocalPath(key, folder);
	const found = await downloadObject({ key, file, signal });
	if (!found) throw new Error(`Nothing is kept under ${key}`);
	return file;
}

/** Stores the file on disk under the key. */
async function uploadFile({
	key,
	file,
	contentType,
}: {
	key: string;
	file: string;
	contentType: string;
}): Promise<void> {
	await putObject({ key, bytes: await readFile(file), contentType });
}

/** The interview's timeline, as planVideo stored it. */
async function readTimeline(folder: string): Promise<Timeline> {
	const key = storage.applications.interviews.video.timeline(folder);
	const bytes = await getObject(key);
	if (bytes === null) throw new Error(`Nothing is kept under ${key}`);
	return TimelineSchema.parse(JSON.parse(new TextDecoder().decode(bytes)));
}

/**
 * The recording's packet times, its file on disk only while they are read, as an hour of camera
 * takes 760 MB. A file ffprobe cannot read, as of an Egress that died, counts as empty.
 */
async function probeRecording(recording: Recording, workspace: Workspace): Promise<Probed> {
	const file = await downloadToWorkspace(recording.key, workspace);
	const read = await safe(() => readPacketTimes(file, workspace.signal));
	await rm(file);
	if (!read.errored()) return { ...recording, packets: read.unwrap() };
	log.warn("Could not read a recording", { key: recording.key, error: read.error() });
	return { ...recording, packets: [] };
}

/** Every recording in the interview's folder, probed one at a time so only one is on disk. */
async function probeRecordings(folder: string): Promise<Probed[]> {
	const keys = await listKeys(`${folder}/`);
	const recordings = keys.map(parseRecording).filter((recording) => recording !== null);
	return withWorkspace(async (workspace) => {
		const probed: Probed[] = [];
		for (const recording of recordings) probed.push(await probeRecording(recording, workspace));
		return probed;
	});
}

/** Works out the interview's timeline from its recordings, and stores it. */
export async function planVideo(interviewId: InterviewId): Promise<VideoPlan> {
	/** The interview's folder, from its application and kind. */
	const interview = await models.interviews.get(interviewId);
	if (interview === null)
		throw ApplicationFailure.nonRetryable(`No interview ${interviewId}`, "InterviewNotFound");
	const folder = storage.applications.interviews[interview.kind].calls.folder(interview.applicationId);

	const timeline = buildTimeline(await probeRecordings(folder));
	await putObject({
		key: storage.applications.interviews.video.timeline(folder),
		bytes: encoder.encode(JSON.stringify(timeline)),
		contentType: JSON_TYPE,
	});
	return { folder, segments: timeline.length };
}

/** Renders one segment of the timeline, and stores it. */
export async function renderSegment({
	folder,
	index,
}: {
	folder: string;
	index: number;
}): Promise<void> {
	const timeline = await readTimeline(folder);
	const segment = timeline.at(index);
	if (segment === undefined) throw new Error(`The timeline has no segment ${index}`);
	await withWorkspace(async (workspace) => {
		const output = join(workspace.folder, "segment.mp4");
		await encodeSegment({
			input: await downloadToWorkspace(segment.camera.key, workspace),
			from: segment.camera.from,
			frames: segment.frames,
			output,
			signal: workspace.signal,
		});
		await uploadFile({
			key: storage.applications.interviews.video.segment({ folder, index }),
			file: output,
			contentType: VIDEO_TYPE,
		});
	});
}

/** Cuts every segment's audio, joins the cuts into one track, and stores it. */
export async function renderAudio(folder: string): Promise<void> {
	const timeline = await readTimeline(folder);
	await withWorkspace(async (workspace) => {
		/** Each file once, as several segments can be cut from one. */
		const keys = new Set(timeline.map((segment) => segment.audio.key));
		await Promise.all([...keys].map((key) => downloadToWorkspace(key, workspace)));

		const output = join(workspace.folder, "audio.m4a");
		await encodeAudio({
			slices: timeline.map((segment) => ({
				input: buildLocalPath(segment.audio.key, workspace.folder),
				from: segment.audio.from,
				seconds: segment.frames / FPS,
			})),
			output,
			signal: workspace.signal,
		});
		await uploadFile({
			key: storage.applications.interviews.video.audio(folder),
			file: output,
			contentType: AUDIO_TYPE,
		});
	});
}

/** Joins the rendered segments and the audio into the final video, and stores it. */
export async function composeVideo(folder: string): Promise<void> {
	const timeline = await readTimeline(folder);
	await withWorkspace(async (workspace) => {
		const output = join(workspace.folder, "final.mp4");
		await joinVideo({
			segments: await Promise.all(
				timeline.map((_, index) =>
					downloadToWorkspace(
						storage.applications.interviews.video.segment({ folder, index }),
						workspace,
					),
				),
			),
			audio: await downloadToWorkspace(
				storage.applications.interviews.video.audio(folder),
				workspace,
			),
			output,
			signal: workspace.signal,
		});
		await uploadFile({
			key: storage.applications.interviews.video.final(folder),
			file: output,
			contentType: VIDEO_TYPE,
		});
	});
}
