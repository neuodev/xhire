/**
 * The activities that build a call's final video, each one step of a workflow: an interview's, in the
 * application workflow, or an admin's playground call's, in the playground workflow. Each writes one
 * object under a key the call's folder fixes, so a retry overwrites what the last attempt wrote. They
 * pass keys, never media; the media goes through a temporary folder, deleted after each.
 *
 *   planVideo → storeSlate (an interview) or storeUserSlate (a playground call)
 *   → renderSegment, for each segment → renderAudio → composeVideo
 */
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { ApplicationFailure, Context, log } from "@temporalio/activity";
import { type ApplicationId, safe, storage, type UserId } from "@xhire/common";
import { models } from "@xhire/db/node";
import { z } from "zod";

import { readProfile } from "@/clients/clerk";
import { downloadObject, getObject, listKeys, putObject } from "@/clients/r2";
import {
	encodeAudio,
	encodeSegment,
	joinVideo,
	readPacketTimes,
	readSilences,
} from "@/video/ffmpeg";
import { buildSlate } from "@/video/marks";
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

/** How long Clerk's image server may take to answer, in ms. */
const PHOTO_TIMEOUT_MS = 30_000;

/** The photo formats an SVG image can hold, as Clerk's image server sends them. */
const PhotoTypeSchema = z.enum(["image/png", "image/jpeg"]);

/** What is asked of Clerk's image server: either format, "image/png, image/jpeg". */
const PHOTO_ACCEPT = PhotoTypeSchema.options.join(", ");

/** The slate's content type. */
const SVG_TYPE = "image/svg+xml";

/** Turns the timeline into the bytes stored. */
const encoder = new TextEncoder();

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

/** Where an object is kept in a workspace's folder: …/screening/audio.m4a → <folder>/audio.m4a */
function buildLocalPath(key: string, folder: string): string {
	return join(folder, basename(key));
}

/** The failure for a file a step needs that is not in the bucket, which no retry mends. */
function buildMissingFailure(key: string): ApplicationFailure {
	return ApplicationFailure.nonRetryable(`Nothing is kept under ${key}`, "VideoFileMissing");
}

/** Downloads the object into the workspace, and gives its file. */
async function downloadToWorkspace(key: string, { folder, signal }: Workspace): Promise<string> {
	const file = buildLocalPath(key, folder);
	const found = await downloadObject({ key, file, signal });
	if (!found) throw buildMissingFailure(key);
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
	if (bytes === null) throw buildMissingFailure(key);
	return TimelineSchema.parse(JSON.parse(new TextDecoder().decode(bytes)));
}

/**
 * The recording's packet times, its file on disk only while they are read, as an hour of camera
 * takes 760 MB. One with no packets adds nothing to the timeline.
 */
async function probeRecording(recording: Recording, workspace: Workspace): Promise<Probed> {
	const file = await downloadToWorkspace(recording.key, workspace);
	const packets = await readPacketTimes(file, workspace.signal);
	const silences = recording.track === "audio" ? await readSilences(file, workspace.signal) : [];
	await rm(file);
	if (packets.length === 0) log.warn("A recording has no packets", { key: recording.key });
	return { ...recording, packets, silences };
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

/**
 * The photo at this URL as a data URL, for the slate to hold whole, labelled with the format the
 * server sent, as ffmpeg draws nothing for a wrong label; null for a format SVG cannot hold, which
 * leaves the slate a plain circle:
 *   content-type: image/jpeg → "data:image/jpeg;base64,/9j/4AAQ…"
 *   content-type: image/webp → null
 */
async function readPhoto(url: string): Promise<string | null> {
	const response = await fetch(url, {
		headers: { accept: PHOTO_ACCEPT },
		signal: AbortSignal.timeout(PHOTO_TIMEOUT_MS),
	});
	if (!response.ok) throw new Error(`Could not fetch the photo: ${response.status}`);

	/** The format alone, without its parameters: "image/jpeg; charset=binary" → "image/jpeg". */
	const sent = response.headers.get("content-type");
	const type = PhotoTypeSchema.safeParse(sent?.split(";").at(0)?.trim());
	if (!type.success) {
		log.warn("The photo is in a format the slate cannot hold", { type: sent });
		return null;
	}
	const bytes = Buffer.from(await response.arrayBuffer());
	return `data:${type.data};base64,${bytes.toString("base64")}`;
}

/**
 * Keeps the picture for where the candidate's camera is off, from their Clerk profile, as
 * storeUserSlate does for the person who applied:
 *   { applicationId: "0b6f…", folder } → the slate of the application's user, at …/slate.svg
 */
export async function storeSlate({
	applicationId,
	folder,
}: {
	applicationId: ApplicationId;
	folder: string;
}): Promise<void> {
	const application = await models.applications.byId(applicationId);
	if (application === null)
		throw ApplicationFailure.nonRetryable(`No application ${applicationId}`, "ApplicationNotFound");
	await storeUserSlate({ userId: application.userId, folder });
}

/**
 * Keeps the picture for where a person's camera is off, from their Clerk profile: a candidate's in an
 * interview, a member of our team's in a playground call. A deleted account's shows a plain circle and
 * no name; a photo in a format SVG cannot hold, a plain circle.
 *   { userId: "user_2Z…", folder: "playground/calls/5d1c…" } → playground/calls/5d1c…/slate.svg
 */
export async function storeUserSlate({
	userId,
	folder,
}: {
	userId: UserId;
	folder: string;
}): Promise<void> {
	const profile = await readProfile(userId);
	const photo = profile.imageUrl === null ? null : await readPhoto(profile.imageUrl);
	const slate = await buildSlate({ name: profile.name, photo });
	await putObject({
		key: storage.applications.interviews.video.slate(folder),
		bytes: encoder.encode(slate),
		contentType: SVG_TYPE,
	});
}

/** Works out the timeline from the recordings in the folder, stores it, and gives its length. */
export async function planVideo(folder: string): Promise<number> {
	const timeline = buildTimeline(await probeRecordings(folder));
	await putObject({
		key: storage.applications.interviews.video.timeline(folder),
		bytes: encoder.encode(JSON.stringify(timeline)),
		contentType: JSON_TYPE,
	});
	return timeline.length;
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
	if (segment === undefined)
		throw ApplicationFailure.nonRetryable(
			`The timeline has no segment ${index}`,
			"VideoSegmentMissing",
		);
	await withWorkspace(async (workspace) => {
		const output = join(workspace.folder, "segment.mp4");
		await encodeSegment({
			picture: {
				file: await downloadToWorkspace(
					segment.camera?.key ?? storage.applications.interviews.video.slate(folder),
					workspace,
				),
				from: segment.camera?.from ?? null,
			},
			muted: segment.muted,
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
