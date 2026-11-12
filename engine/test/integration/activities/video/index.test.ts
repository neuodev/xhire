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
	ApplicationIdSchema,
	PlaygroundCallIdSchema,
	safe,
	storage,
	UserIdSchema,
} from "@xhire/common";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
	composeVideo,
	planVideo,
	renderAudio,
	renderSegment,
	storeSlate,
	storeUserSlate,
} from "@/activities/video";
import { buildSlate } from "@/video/marks";
import { FPS, TimelineSchema } from "@/video/timeline";

const execFileAsync = promisify(execFile);

vi.mock("@aws-sdk/client-s3", () => import("@test/s3"));

/** The local bucket the engine reads and writes, set before the first read. */
const { put, bytes, text, stubEnv } = await localBucket("xhire");

/** The folder of the interview the clips are of. */
const folder = storage.applications.interviews.screening.calls.folder(
	ApplicationIdSchema.parse("0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90"),
);

/** A folder with no recordings. */
const SILENT_FOLDER = "f/silent";

/** A folder no timeline was stored in. */
const EMPTY_FOLDER = "f/none";

/** A folder whose timeline names files it does not hold. */
const MISSING_FOLDER = "f/missing";

/** A folder the camera-off picture is stored in. */
const SLATE_FOLDER = "f/slate";

/** How long the clips run, in seconds. */
const CLIP_SECONDS = 10;

/** The part of the camera's clip that is off, in seconds. */
const PAUSE = { from: 4, to: 6 };

/** A folder for the clips, and what the test reads back. */
let scratch: string;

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
	scratch = await mkdtemp(join(tmpdir(), "video-test-"));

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

	put(
		storage.applications.interviews.video.slate(folder),
		new TextEncoder().encode(await buildSlate({ name: "Galal", photo: null })),
	);

	/** What the folder also holds: a recording of a died Egress, and the agent's files. */
	put(`${folder}/camera-TR_VCdied-20261017153100000.webm`, new TextEncoder().encode("not a video"));
	put(`${folder}/audio-20261017153100000.ogg`, new TextEncoder().encode("not a video"));
	put(`${folder}/transcript-RM_9kFi.json`, new TextEncoder().encode("{}"));
});

/** Puts back what a test took away, as PATH, leaving the bucket's settings. */
afterEach(() => {
	vi.unstubAllEnvs();
	stubEnv();
});

afterAll(async () => {
	vi.unstubAllEnvs();
	await rm(scratch, { recursive: true, force: true });
});

describe("the final video", () => {
	it("shows the photo through the camera-off pause, all of it in sync", async () => {
		const segments = await runActivity(planVideo, folder);

		expect(segments).toBe(3);

		for (let index = 0; index < segments; index++)
			await runActivity(renderSegment, { folder, index });
		await runActivity(renderAudio, folder);
		await runActivity(composeVideo, folder);

		const final = storage.applications.interviews.video.final(folder);
		const stored = text(storage.applications.interviews.video.timeline(folder));
		if (stored === null) throw new Error("No timeline is kept");
		const timeline = TimelineSchema.parse(JSON.parse(stored));
		const frames = timeline.reduce((sum, segment) => sum + segment.frames, 0);

		/** All 10 s of the audio, the pause included, on a frame or two either way. */
		expect(frames / FPS).toBeCloseTo(CLIP_SECONDS, 0);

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
		const segments = await runActivity(planVideo, folder);

		await runActivity(renderSegment, { folder, index: 0 });

		expect(segments).toBe(3);
		expect(
			bytes(storage.applications.interviews.video.segment({ folder, index: 0 })),
		).not.toBeNull();
	});

	it("plans no segments for a folder with no recordings", async () => {
		expect(await runActivity(planVideo, SILENT_FOLDER)).toBe(0);
	});

	it("fails so it is tried again when ffprobe fails for another reason than the file", async () => {
		vi.stubEnv("PATH", "");

		const planned = await safe(runActivity(planVideo, folder));

		expect(planned.error()?.message).toContain("ENOENT");
	});

	it.each([
		["a segment", () => runActivity(renderSegment, { folder: EMPTY_FOLDER, index: 0 })],
		["the audio", () => runActivity(renderAudio, EMPTY_FOLDER)],
		["the final video", () => runActivity(composeVideo, EMPTY_FOLDER)],
	])("fails without retry for %s with no timeline", async (_, render) => {
		const rendered = await safe(render());

		expect(rendered.error()).toMatchObject({ type: "VideoFileMissing", nonRetryable: true });
	});

	it("fails without retry for a file the timeline names and the bucket does not hold", async () => {
		put(
			storage.applications.interviews.video.timeline(MISSING_FOLDER),
			new TextEncoder().encode(
				JSON.stringify([
					{
						camera: { key: `${MISSING_FOLDER}/camera.webm`, from: 0 },
						audio: { key: `${MISSING_FOLDER}/audio.ogg`, from: 0 },
						muted: [],
						frames: 1,
					},
				]),
			),
		);

		const rendered = await safe(runActivity(renderSegment, { folder: MISSING_FOLDER, index: 0 }));

		expect(rendered.error()).toMatchObject({ type: "VideoFileMissing", nonRetryable: true });
	});

	it("fails for a segment the timeline does not have", async () => {
		const rendered = await safe(runActivity(renderSegment, { folder, index: 99 }));

		expect(rendered.error()).toMatchObject({ type: "VideoSegmentMissing", nonRetryable: true });
	});
});

/** A photo's first bytes, as a JPEG starts: base64 "/9j/4A==". */
const PHOTO = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);

/** Where Clerk keeps the candidate's photo. */
const PHOTO_URL = "https://img.clerk.com/galal";

/** Clerk, with the candidate named Galal and their photo served as `type`. */
function fakeClerk(type: string): void {
	vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
		const url = new URL(String(input));
		if (url.href === PHOTO_URL) return new Response(PHOTO, { headers: { "content-type": type } });
		return Response.json([
			{
				id: url.searchParams.get("user_id"),
				first_name: "Galal",
				last_name: null,
				primary_email_address_id: null,
				email_addresses: [],
				image_url: PHOTO_URL,
			},
		]);
	});
}

describe("storeSlate", () => {
	beforeAll(() => memoryDb());

	beforeEach(() => vi.stubEnv("CLERK_SECRET_KEY", "sk_test"));

	afterEach(() => vi.restoreAllMocks());

	it("labels the photo with the format Clerk sends, so ffmpeg can draw it", async () => {
		fakeClerk("image/jpeg; charset=binary");
		const applicationId = await application({ linkedin: null });

		await runActivity(storeSlate, { applicationId, folder: SLATE_FOLDER });

		const slate = text(storage.applications.interviews.video.slate(SLATE_FOLDER));
		expect(slate).toContain('href="data:image/jpeg;base64,/9j/4A=="');
		expect(slate).toContain(">Galal</text>");
	});

	it("leaves a plain circle for a photo in a format SVG cannot hold", async () => {
		fakeClerk("image/webp");
		const applicationId = await application({ linkedin: null });

		await runActivity(storeSlate, { applicationId, folder: SLATE_FOLDER });

		const slate = text(storage.applications.interviews.video.slate(SLATE_FOLDER));
		expect(slate).toContain('href=""');
		expect(slate).toContain(">Galal</text>");
	});

	it("fails without retry for an application that is not kept", async () => {
		const stored = await safe(
			runActivity(storeSlate, { applicationId: MISSING_APPLICATION, folder: SLATE_FOLDER }),
		);

		expect(stored.error()).toMatchObject({ type: "ApplicationNotFound", nonRetryable: true });
	});
});

/** An application no row is kept for. */
const MISSING_APPLICATION = ApplicationIdSchema.parse("9d3c1b7a-2e4f-4a6b-8c1d-5e7f9a0b2c3d");

/** The folder of a playground call, whose slate is its tester's. */
const CALL_FOLDER = storage.playground.folder(
	PlaygroundCallIdSchema.parse("5d1c8e2a-7b3f-4c9d-a1e6-0f2b4d6c8a9e"),
);

/** The member of our team who tested the call. */
const TESTER = UserIdSchema.parse("9e3b5d71-2a4c-4e6f-b8d0-1c3e5f7a9b2d");

describe("storeUserSlate", () => {
	beforeEach(() => vi.stubEnv("CLERK_SECRET_KEY", "sk_test"));

	afterEach(() => vi.restoreAllMocks());

	it("keeps the tester's photo and name in the call's folder", async () => {
		fakeClerk("image/png");

		await runActivity(storeUserSlate, { userId: TESTER, folder: CALL_FOLDER });

		const slate = text(storage.applications.interviews.video.slate(CALL_FOLDER));
		expect(slate).toContain('href="data:image/png;base64,/9j/4A=="');
		expect(slate).toContain(">Galal</text>");
	});
});
