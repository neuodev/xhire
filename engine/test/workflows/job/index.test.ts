import { fileURLToPath } from "node:url";
import { ApplicationFailure } from "@temporalio/activity";
import { TestWorkflowEnvironment } from "@temporalio/testing";
import { bundleWorkflowCode, Worker } from "@temporalio/worker";
import type { JobFullState } from "@xhire/db/node";
import { JOB_WORKFLOW, type JobSignal, jobWorkflowId } from "@xhire/workflows";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import * as real from "@/activities";
import { bundlerOptions } from "@/bundler";
import { SIGNAL_BATCH } from "@/workflows/job/state";

const WORKFLOWS = fileURLToPath(new URL("../../../src/workflows/index.ts", import.meta.url));
const TASK_QUEUE = "test-job";

/** An in-process Temporal test server, and the workflows bundled once for every test here. */
let env: TestWorkflowEnvironment;
let bundle: string;

beforeAll(async () => {
	env = await TestWorkflowEnvironment.createTimeSkipping();
	({ code: bundle } = await bundleWorkflowCode({ workflowsPath: WORKFLOWS, ...bundlerOptions }));
});

afterAll(async () => {
	await env.teardown();
});

/** How often, and how many times, `waitUntil` looks. */
const POLL_MS = 20;
const POLLS = 200;

/** Waits until `check` holds, in real time, as the run works on the worker beside the test. */
async function waitUntil(check: () => boolean): Promise<void> {
	for (let poll = 0; poll < POLLS && !check(); poll++)
		await new Promise((resolve) => setTimeout(resolve, POLL_MS));
	expect(check()).toBe(true);
}

/** The job's activities stubbed: D1 holding `applicationIds`, and every batch signalled kept. */
function stub(applicationIds: string[] = []) {
	const batches: string[][] = [];
	const dbState = { current: { applicationIds } satisfies JobFullState, reads: 0 };
	const activities = {
		...real,
		readJobDbState: async () => {
			dbState.reads += 1;
			return dbState.current;
		},
		signalApplications: async (args: { applicationIds: readonly string[] }) => {
			batches.push([...args.applicationIds]);
		},
	};
	return {
		activities,
		batches,
		dbState,
		signalled: () => batches.flat(),
	};
}

/** Runs a worker with these activities until `check` is done. */
async function runWorker(activities: object, check: () => Promise<void>): Promise<void> {
	const worker = await Worker.create({
		connection: env.nativeConnection,
		taskQueue: TASK_QUEUE,
		workflowBundle: { code: bundle },
		activities,
	});
	await worker.runUntil(check);
}

/** signalWithStart, as @xhire/workflows/client sends it. */
function sendSignal(jobId: string, signal: JobSignal, payload: unknown) {
	return env.client.workflow.signalWithStart(JOB_WORKFLOW, {
		taskQueue: TASK_QUEUE,
		workflowId: jobWorkflowId(jobId),
		args: [{ jobId }],
		signal,
		signalArgs: [payload],
	});
}

/** A run started with this state, as one handed it at continue-as-new. */
function startHanded(jobId: string, state: unknown) {
	return env.client.workflow.start(JOB_WORKFLOW, {
		taskQueue: TASK_QUEUE,
		workflowId: jobWorkflowId(jobId),
		args: [{ jobId, state }],
	});
}

describe("the job workflow", () => {
	it("starts an application's workflow when its candidate applies, and stays open", async () => {
		const { activities, signalled } = stub();
		const jobId = crypto.randomUUID();
		const applicationId = crypto.randomUUID();

		await runWorker(activities, async () => {
			const handle = await sendSignal(jobId, "applied", { applicationId });
			await waitUntil(() => signalled().length === 1);
			expect(signalled()).toEqual([applicationId]);
			expect((await handle.describe()).status.name).toBe("RUNNING");

			const later = crypto.randomUUID();
			await handle.signal("applied", { applicationId: later });
			await waitUntil(() => signalled().length === 2);
			expect(signalled()).toEqual([applicationId, later]);
			await handle.terminate("the test is done");
		});
	});

	it("signals an application once when D1 and the signal both name it", async () => {
		const applicationId = crypto.randomUUID();
		const { activities, signalled } = stub([applicationId]);

		await runWorker(activities, async () => {
			const handle = await sendSignal(crypto.randomUUID(), "applied", { applicationId });
			await waitUntil(() => signalled().length > 0);
			await handle.terminate("the test is done");
		});

		expect(signalled()).toEqual([applicationId]);
	});

	it("signals a large job in batches, every application once", async () => {
		const applicationIds = Array.from({ length: SIGNAL_BATCH * 2 + 1 }, () => crypto.randomUUID());
		const { activities, batches, signalled } = stub(applicationIds);

		await runWorker(activities, async () => {
			const handle = await sendSignal(crypto.randomUUID(), "resume", {});
			await waitUntil(() => signalled().length === applicationIds.length);
			await handle.terminate("the test is done");
		});

		expect(batches.map((batch) => batch.length)).toEqual([SIGNAL_BATCH, SIGNAL_BATCH, 1]);
		expect(signalled()).toEqual(applicationIds);
	});

	it("drops a payload that is not its signal's", async () => {
		const { activities, signalled, dbState } = stub();

		await runWorker(activities, async () => {
			const handle = await sendSignal(crypto.randomUUID(), "applied", { applicationId: "1" });
			await waitUntil(() => dbState.reads === 1);
			const applicationId = crypto.randomUUID();
			await handle.signal("applied", { applicationId });
			await waitUntil(() => signalled().length === 1);
			expect(signalled()).toEqual([applicationId]);
			await handle.terminate("the test is done");
		});
	});

	it("fails for a job that does not exist, signalling nothing", async () => {
		const { activities, signalled } = stub();
		const failing = {
			...activities,
			readJobDbState: async () => {
				throw ApplicationFailure.nonRetryable("No job", "JobNotFound");
			},
		};

		await runWorker(failing, async () => {
			const handle = await sendSignal(crypto.randomUUID(), "resume", {});
			await expect(handle.result()).rejects.toThrow();
		});

		expect(signalled()).toEqual([]);
	});
});

describe("a job run terminated, then started again", () => {
	it("signals every application in D1 again, healing any that was terminated too", async () => {
		const first = crypto.randomUUID();
		const second = crypto.randomUUID();
		const { activities, signalled, dbState } = stub();
		const jobId = crypto.randomUUID();

		await runWorker(activities, async () => {
			const handle = await sendSignal(jobId, "applied", { applicationId: first });
			await waitUntil(() => signalled().length === 1);
			await handle.terminate("the test restarts it");
			dbState.current = { applicationIds: [first, second] };

			const restarted = await sendSignal(jobId, "resume", {});
			await waitUntil(() => signalled().length === 3);
			await restarted.terminate("the test is done");
		});

		expect(signalled()).toEqual([first, first, second]);
	});
});

describe("a job run handed a state at continue-as-new", () => {
	it("takes this build's shape as it is, reading nothing from D1", async () => {
		const { activities, signalled, dbState } = stub();
		const jobId = crypto.randomUUID();
		const applicationId = crypto.randomUUID();

		await runWorker(activities, async () => {
			const handle = await startHanded(jobId, { jobId, unsignalled: [applicationId] });
			await waitUntil(() => signalled().length === 1);
			await handle.terminate("the test is done");
		});

		expect(dbState.reads).toBe(0);
		expect(signalled()).toEqual([applicationId]);
	});

	it("rebuilds from D1 when an older build handed on another shape", async () => {
		const applicationId = crypto.randomUUID();
		const { activities, signalled, dbState } = stub([applicationId]);

		await runWorker(activities, async () => {
			const handle = await startHanded(crypto.randomUUID(), { applicants: 3 });
			await waitUntil(() => signalled().length === 1);
			await handle.terminate("the test is done");
		});

		expect(dbState.reads).toBe(1);
		expect(signalled()).toEqual([applicationId]);
	});
});
