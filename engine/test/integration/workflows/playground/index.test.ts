/**
 * The call playground's workflow on Temporal's time-skipping test server, reached as our voice
 * agent reaches it: signalWithStart on the call-ended signal. Its reads and writes of the call's row are the real
 * activities, on a real database in memory, so each test reads the row as the playground does. What
 * reaches LiveKit and renders on ffmpeg stands in (the video activities run on real ffmpeg in
 * test/integration/activities/video), each call kept for the test to read.
 */
import { fileURLToPath } from "node:url";
import { ApplicationFailure } from "@temporalio/activity";
import type { WorkflowHandle } from "@temporalio/client";
import { TestWorkflowEnvironment } from "@temporalio/testing";
import { bundleWorkflowCode, Worker } from "@temporalio/worker";
import { memoryDb } from "@test/db";
import { reportWorkflowCoverage, startWorkflowCoverage } from "@test/nyc";
import { newPlaygroundCallId, playgroundCall, TESTER } from "@test/playground";
import { type PlaygroundCallId, storage } from "@xhire/common";
import { models } from "@xhire/db/node";
import {
	CALL_PLAYGROUND_SIGNAL,
	CALL_PLAYGROUND_WORKFLOW,
	callPlaygroundWorkflowId,
	MEDIA_TASK_QUEUE,
} from "@xhire/workflows";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import * as real from "@/activities";
import type * as video from "@/activities/video";
import { bundlerOptions } from "@/bundler";

/** The workflows, bundled for the test's worker as the engine bundles them. */
const WORKFLOWS = fileURLToPath(new URL("../../../../src/workflows/index.ts", import.meta.url));

/** The task queue the test's workflow worker polls. */
const TASK_QUEUE = "playground-test";

/** Every activity the engine has, by name: what the stand-ins are picked from. */
type Activities = typeof real & typeof video;

/** The activities that stand in for LiveKit and ffmpeg. */
type StandIns = Pick<
	Activities,
	| "awaitRecordings"
	| "planVideo"
	| "storeUserSlate"
	| "renderSegment"
	| "renderAudio"
	| "composeVideo"
>;

/** How many segments a call's timeline cuts into, unless a test says otherwise. */
const SEGMENTS = 2;

/** The steps a call's video is built in, each as its stand-in was called. */
const BUILT = [
	"awaitRecordings",
	"planVideo",
	"storeUserSlate",
	"renderSegment",
	"renderSegment",
	"renderAudio",
	"composeVideo",
];

/** How often `until` looks, in ms, and how many times: 250 × 20 ms = 5 s of real time. */
const POLL_MS = 20;
const POLLS = 250;

/** The time-skipping test server, started once for the file. */
let env: TestWorkflowEnvironment;

/** The workflows' bundled code, instrumented, built once for the file. */
let bundle: string;

/** What the workflows' code ran, across every test here: the run fails unless it is all of it. */
const coverage = startWorkflowCoverage();

beforeAll(async () => {
	memoryDb();
	env = await TestWorkflowEnvironment.createTimeSkipping();
	({ code: bundle } = await bundleWorkflowCode(
		coverage.augmentBundleOptions({ workflowsPath: WORKFLOWS, ...bundlerOptions }),
	));
});

afterAll(async () => {
	await env.teardown();
	expect(await reportWorkflowCoverage({ coverage, folder: "src/workflows/playground" })).toEqual(
		{},
	);
});

/** Waits until `done` holds, in real time, as the run works on the worker beside the test. */
async function until(done: () => boolean): Promise<void> {
	for (let poll = 0; poll < POLLS && !done(); poll++)
		await new Promise((resolve) => setTimeout(resolve, POLL_MS));
	if (!done()) throw new Error("It never happened");
}

/**
 * The stand-ins for LiveKit and ffmpeg, each keeping its name and what it was given as it is called:
 * the recordings all written, a timeline of SEGMENTS, every render done, unless `overrides` says
 * otherwise.
 */
function standIn(overrides: Partial<StandIns> = {}) {
	const calls: { name: string; input: unknown }[] = [];
	const kept: StandIns = {
		awaitRecordings: async () => {},
		planVideo: async () => SEGMENTS,
		storeUserSlate: async () => {},
		renderSegment: async () => {},
		renderAudio: async () => {},
		composeVideo: async () => {},
		...overrides,
	};
	/** Each stand-in, keeping its call before it runs. */
	const watched: StandIns = {
		awaitRecordings: async (room) => {
			calls.push({ name: "awaitRecordings", input: room });
			return kept.awaitRecordings(room);
		},
		planVideo: async (folder) => {
			calls.push({ name: "planVideo", input: folder });
			return kept.planVideo(folder);
		},
		storeUserSlate: async (slate) => {
			calls.push({ name: "storeUserSlate", input: slate });
			return kept.storeUserSlate(slate);
		},
		renderSegment: async (segment) => {
			calls.push({ name: "renderSegment", input: segment });
			return kept.renderSegment(segment);
		},
		renderAudio: async (folder) => {
			calls.push({ name: "renderAudio", input: folder });
			return kept.renderAudio(folder);
		},
		composeVideo: async (folder) => {
			calls.push({ name: "composeVideo", input: folder });
			return kept.composeVideo(folder);
		},
	};
	return { activities: { ...real, ...watched }, calls };
}

/** Waits until the run's history holds `count` signals, looking every POLL_MS in real time. */
async function waitForSignals(
	handle: Pick<WorkflowHandle, "fetchHistory">,
	count: number,
): Promise<void> {
	for (let poll = 0; poll < POLLS; poll++) {
		const { events } = await handle.fetchHistory();
		const signals = events?.filter((event) => event.workflowExecutionSignaledEventAttributes);
		if (signals?.length === count) return;
		await new Promise((resolve) => setTimeout(resolve, POLL_MS));
	}
	throw new Error("The run never took the signals");
}

/** A promise held pending until `resolve` is called, as an activity still running. */
function holdOpen(): { promise: Promise<void>; resolve: () => void } {
	const held = { resolve: () => {} };
	const promise = new Promise<void>((resolve) => Object.assign(held, { resolve }));
	return { promise, resolve: () => held.resolve() };
}

/** The names of the stand-ins called, in order. */
function names(calls: readonly { name: string }[]): string[] {
	return calls.map((call) => call.name);
}

/**
 * Runs `check` with a worker on the workflows' queue and one on the engine-media queue, both with
 * these activities.
 */
async function runWorkers(activities: object, check: () => Promise<void>): Promise<void> {
	const worker = await Worker.create(
		coverage.augmentWorkerOptionsWithBundle({
			connection: env.nativeConnection,
			taskQueue: TASK_QUEUE,
			workflowBundle: { code: bundle },
			activities,
		}),
	);
	const media = await Worker.create({
		connection: env.nativeConnection,
		taskQueue: MEDIA_TASK_QUEUE,
		activities,
	});
	await worker.runUntil(() => media.runUntil(check));
}

/** signalWithStart, as our voice agent sends it once the call closes, with this signal's input. */
function endCall(callId: PlaygroundCallId, input: unknown = {}) {
	return env.client.workflow.signalWithStart(CALL_PLAYGROUND_WORKFLOW, {
		taskQueue: TASK_QUEUE,
		workflowId: callPlaygroundWorkflowId(callId),
		args: [{ callId }],
		signal: CALL_PLAYGROUND_SIGNAL,
		signalArgs: [input],
	});
}

/** Ends the call, and waits for the run it started, or reached, to end. */
async function endCallAndWait(callId: PlaygroundCallId, input: unknown = {}): Promise<void> {
	const handle = await endCall(callId, input);
	await handle.result();
}

describe("the call playground's workflow", () => {
	it("builds the call's video in its folder, with the tester's slate, and keeps each step", async () => {
		const callId = await playgroundCall();
		const folder = storage.playground.folder(callId);
		const { activities, calls } = standIn();

		await runWorkers(activities, () => endCallAndWait(callId));

		/** The steps in order, but the segments, which render at once, so either may come first. */
		const segments = calls.filter((call) => call.name === "renderSegment");
		expect(calls.filter((call) => call.name !== "renderSegment")).toEqual([
			{ name: "awaitRecordings", input: callId },
			{ name: "planVideo", input: folder },
			{ name: "storeUserSlate", input: { userId: TESTER, folder } },
			{ name: "renderAudio", input: folder },
			{ name: "composeVideo", input: folder },
		]);
		expect(segments).toHaveLength(2);
		expect(segments).toEqual(
			expect.arrayContaining([
				{ name: "renderSegment", input: { folder, index: 0 } },
				{ name: "renderSegment", input: { folder, index: 1 } },
			]),
		);
		/** Both segments after the slate and before the sound. */
		const firstSegment = calls.findIndex((call) => call.name === "renderSegment");
		const lastSegment = calls.findLastIndex((call) => call.name === "renderSegment");
		expect(firstSegment).toBeGreaterThan(calls.findIndex((call) => call.name === "storeUserSlate"));
		expect(lastSegment).toBeLessThan(calls.findIndex((call) => call.name === "renderAudio"));
		expect(await models.playground.byId(callId)).toMatchObject({
			recordedAt: expect.any(Number),
			video: `playground/calls/${callId}/final.mp4`,
			failure: null,
		});
	});

	it("builds the video once when the call ends again while it is built", async () => {
		const callId = await playgroundCall();
		/** The recordings, held running until the second end has reached the run. */
		const recordings = holdOpen();
		const { activities, calls } = standIn({ awaitRecordings: () => recordings.promise });

		await runWorkers(activities, async () => {
			const handle = await endCall(callId);
			await until(() => calls.length === 1);
			await endCall(callId);
			await waitForSignals(handle, 2);
			recordings.resolve();
			await handle.result();
		});

		expect(names(calls)).toEqual(BUILT);
		expect((await models.playground.byId(callId))?.video).toBe(
			`playground/calls/${callId}/final.mp4`,
		);
	});

	it("builds nothing more when the call ends again after its video is built", async () => {
		const callId = await playgroundCall();
		const { activities, calls } = standIn();

		await runWorkers(activities, async () => {
			await endCallAndWait(callId);
			await endCallAndWait(callId);
		});

		expect(names(calls)).toEqual(BUILT);
	});

	it("keeps why the video failed when a step fails for good, as the step said it", async () => {
		const callId = await playgroundCall();
		const { activities, calls } = standIn({
			composeVideo: async () => {
				throw ApplicationFailure.nonRetryable("ffmpeg exited with code 1", "VideoFailed");
			},
		});

		await runWorkers(activities, () => endCallAndWait(callId));

		expect(names(calls)).toEqual(BUILT);
		expect(await models.playground.byId(callId)).toMatchObject({
			recordedAt: expect.any(Number),
			video: null,
			failure: "ffmpeg exited with code 1",
		});
	});

	it("fails the video, unrecorded, when a recording never ends", async () => {
		const callId = await playgroundCall();
		const { activities, calls } = standIn({
			awaitRecordings: async () => {
				throw ApplicationFailure.nonRetryable("1 recordings run", "RecordingsPending");
			},
		});

		await runWorkers(activities, () => endCallAndWait(callId));

		expect(names(calls)).toEqual(["awaitRecordings"]);
		expect(await models.playground.byId(callId)).toMatchObject({
			recordedAt: null,
			video: null,
			failure: "1 recordings run",
		});
	});

	it("fails the video of a call that recorded no sound, before its slate", async () => {
		const callId = await playgroundCall();
		const { activities, calls } = standIn({ planVideo: async () => 0 });

		await runWorkers(activities, () => endCallAndWait(callId));

		expect(names(calls)).toEqual(["awaitRecordings", "planVideo"]);
		expect(await models.playground.byId(callId)).toMatchObject({
			recordedAt: expect.any(Number),
			video: null,
			failure: "The call recorded no sound",
		});
	});

	it("builds nothing for a call no row is kept for", async () => {
		const { activities, calls } = standIn();

		await runWorkers(activities, () => endCallAndWait(newPlaygroundCallId()));

		expect(calls).toEqual([]);
	});

	it("ends, building nothing, when the call's end never comes in a form it knows", async () => {
		const callId = await playgroundCall();
		const { activities, calls } = standIn();

		await runWorkers(activities, () => endCallAndWait(callId, { reason: "left" }));

		expect(calls).toEqual([]);
		expect(await models.playground.byId(callId)).toMatchObject({ recordedAt: null, video: null });
	});
});
