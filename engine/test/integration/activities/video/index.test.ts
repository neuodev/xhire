/** The building of a final video on real ffmpeg, from clips it makes: only the bucket is ours. */
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { promisify } from "node:util";
import { MockActivityEnvironment } from "@temporalio/testing";
import { localBucket } from "@test/bucket";
import { application, memoryDb } from "@test/db";
import {
	type ApplicationId,
	type InterviewId,
	InterviewIdSchema,
	type InterviewKind,
	safe,
	storage,
} from "@xhire/common";
import { models } from "@xhire/db/node";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { composeVideo, planVideo, renderAudio, renderSegment } from "@/activities/video";
import { FPS, TimelineSchema } from "@/video/timeline";

const execFileAsync = promisify(execFile);

/** The local bucket the engine reads and writes, set before the first read. */
const { put, bytes, text, stubEnv } = await localBucket("xhire");

/** The interview the clips are of. */
const INTERVIEW = InterviewIdSchema.parse("7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c");

/** An interview with no recordings. */
const SILENT_INTERVIEW = InterviewIdSchema.parse("9f9f5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c");

/** An interview we do not hold. */
const MISSING_INTERVIEW = InterviewIdSchema.parse("00000000-0000-4000-8000-000000000000");

/** A folder no timeline was stored in. */
const EMPTY_FOLDER = "f/none";

/** How long the clips run, in seconds. */
const CLIP_SECONDS = 10;

/** The part of the camera's clip that is off, in seconds. */
const PAUSE = { from: 4, to: 6 };

/** A folder for the clips, and what the test reads back. */
let scratch: string;

/** The folder of the interview the clips are of. */
let folder: string;

/** Invites the application's candidate to an interview of this kind, and gives the application. */
async function inviteInterview(id: InterviewId, kind: InterviewKind): Promise<ApplicationId> {
	const applicationId = await application({ linkedin: null });
	await models.interviews.invite({
		id,
		applicationId,
		kind,
		plan: storage.plans.plan(applicationId, id),
		invitedAt: 0,
		expiresAt: 1,
		sections: [],
	});
	return applicationId;
}

/** Makes a clip with ffmpeg, and stores it under `key`. */
async function storeClip(key: string, args: string[]): Promise<void> {
	const file = join(scratch, basename(key));
	await execFileAsync("ffmpeg", ["-v", "error", "-y", ...args, file]);
	put(key, await readFile(file));
}

/** What ffprobe prints about the object under `key`, on the disk for it. */
async function probeObject(key: string, args: string[]): Promise<string> {
	const file = join(scratch, `read-${basename(key)}`);
	const stored = bytes(key);
	if (stored === null) throw new Error(`Nothing is kept under ${key}`);
	await writeFile(file, stored);
	const { stdout } = await execFileAsync("ffprobe", [
		"-v",
		"error",
		...args,
		"-of",
		"csv=p=0",
		file,
	]);
	return stdout.trim();
}

/** Runs an activity as a worker would. */
function runActivity<A extends unknown[], R>(
	activity: (...args: A) => Promise<R>,
	...args: A
): Promise<R> {
	return new MockActivityEnvironment().run(activity, ...args);
}

beforeAll(async () => {
	stubEnv();
	memoryDb();
	scratch = await mkdtemp(join(tmpdir(), "video-test-"));
	folder = storage.applications.interviews.screening.calls.folder(
		await inviteInterview(INTERVIEW, "screening"),
	);

	/** 10 s of voices, and 10 s of camera that is off from 4 s to 6 s, starting 16 ms later. */
	await storeClip(`${folder}/audio-20261017153012345.ogg`, [
		"-f",
		"lavfi",
		"-i",
		`sine=duration=${CLIP_SECONDS}`,
		"-c:a",
		"libopus",
	]);
	await storeClip(`${folder}/camera-TR_VC3nmXd6-20261017153012361.webm`, [
		"-f",
		"lavfi",
		"-i",
		`testsrc=size=320x180:rate=30:duration=${CLIP_SECONDS}`,
		"-vf",
		`select='not(between(t,${PAUSE.from},${PAUSE.to}))'`,
		"-fps_mode",
		"passthrough",
		"-c:v",
		"libvpx",
		"-deadline",
		"realtime",
		"-cpu-used",
		"8",
	]);

	/** What the folder also holds: a recording of a died Egress, and the agent's files. */
	put(`${folder}/camera-TR_VCdied-20261017153100000.webm`, new TextEncoder().encode("not a video"));
	put(`${folder}/transcript-RM_9kFi.json`, new TextEncoder().encode("{}"));
});

afterAll(async () => {
	vi.unstubAllEnvs();
	await rm(scratch, { recursive: true, force: true });
});

describe("the final video", () => {
	it("keeps the two parts around the camera-off pause, side by side and in sync", async () => {
		const plan = await runActivity(planVideo, INTERVIEW);

		expect(plan).toEqual({ folder, segments: 2 });

		for (let index = 0; index < plan.segments; index++)
			await runActivity(renderSegment, { folder, index });
		await runActivity(renderAudio, folder);
		await runActivity(composeVideo, folder);

		const final = storage.applications.interviews.video.final(folder);
		const stored = text(storage.applications.interviews.video.timeline(folder));
		if (stored === null) throw new Error("No timeline is kept");
		const timeline = TimelineSchema.parse(JSON.parse(stored));
		const frames = timeline.reduce((sum, segment) => sum + segment.frames, 0);

		/** The camera's 8 s, 4 s on each side of the pause, on a frame or two either way. */
		expect(frames / FPS).toBeCloseTo(CLIP_SECONDS - (PAUSE.to - PAUSE.from), 0);

		const video = await probeObject(final, [
			"-select_streams",
			"v:0",
			"-count_packets",
			"-show_entries",
			"stream=nb_read_packets,width,height,duration",
		]);
		expect(video).toBe(`1280,720,${(frames / FPS).toFixed(6)},${frames}`);

		const audio = await probeObject(final, [
			"-select_streams",
			"a:0",
			"-show_entries",
			"stream=duration",
		]);
		expect(Number(audio)).toBeCloseTo(frames / FPS, 1);
	});

	it("gives the same keys again when retried, overwriting them", async () => {
		const plan = await runActivity(planVideo, INTERVIEW);

		await runActivity(renderSegment, { folder, index: 0 });

		expect(plan.segments).toBe(2);
		expect(
			bytes(storage.applications.interviews.video.segment({ folder, index: 0 })),
		).not.toBeNull();
	});

	it("plans no segments for an interview with no recordings", async () => {
		const applicationId = await inviteInterview(SILENT_INTERVIEW, "technical");

		expect(await runActivity(planVideo, SILENT_INTERVIEW)).toEqual({
			folder: storage.applications.interviews.technical.calls.folder(applicationId),
			segments: 0,
		});
	});

	it("fails without retry for an interview we do not hold", async () => {
		const planned = await safe(runActivity(planVideo, MISSING_INTERVIEW));

		expect(planned.errored()).toBe(true);
		expect(planned.error()).toMatchObject({ type: "InterviewNotFound", nonRetryable: true });
	});

	it.each([
		["a segment", () => runActivity(renderSegment, { folder: EMPTY_FOLDER, index: 0 })],
		["the audio", () => runActivity(renderAudio, EMPTY_FOLDER)],
		["the final video", () => runActivity(composeVideo, EMPTY_FOLDER)],
	])("fails for %s with no timeline", async (_, render) => {
		const rendered = await safe(render());

		expect(rendered.errored()).toBe(true);
	});

	it("fails for a segment the timeline does not have", async () => {
		const rendered = await safe(runActivity(renderSegment, { folder, index: 99 }));

		expect(rendered.errored()).toBe(true);
	});
});
