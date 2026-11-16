import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { TestWorkflowEnvironment } from "@temporalio/testing";
import { bundleWorkflowCode, Worker } from "@temporalio/worker";
import { applicant, application as applyToJob, memoryDb } from "@test/db";
import { reportWorkflowCoverage, startWorkflowCoverage } from "@test/nyc";
import { waitUntilSettled } from "@test/temporal";
import {
	type ApplicationId,
	egp,
	fraction,
	HOSTS_BY_ENVIRONMENT,
	type JobId,
	newApplicationId,
	newJobId,
	newTransactionId,
	type OrgId,
	points,
	safe,
	UserIdSchema,
} from "@xhire/common";
import { models } from "@xhire/db/node";
import {
	type ApplicationIdlePhase,
	type ApplicationPhase,
	applicationWorkflowId,
	buildDeploymentWorkflowId,
	JOB_WORKFLOW,
	jobWorkflowId,
	TASK_QUEUE,
} from "@xhire/workflows";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import * as real from "@/activities";
import { loadApplication } from "@/activities/application";
import { bundlerOptions } from "@/bundler";
import { workflows } from "@/clients/temporal";
import { MAX_WAIT_MS } from "@/gates/choose";
import { type JobRunState, type RoundAsked, SIGNAL_BATCH } from "@/workflows/job/state";

/**
 * The job workflow on Temporal's real dev server: its activities are the real ones, on a real database,
 * and its signals go out over the server's real HTTP API. The workflow they reach is a stand-in
 * (workflows.ts), except where a test says otherwise. A scenario is made by seeding the database, or by
 * starting a run with a state as continue-as-new hands one on. A test only ever watches an activity, or
 * delays it to hold a race open: the activity itself always runs.
 */

/** The real workflows, for the test that runs the job beside a real application. */
const REAL_WORKFLOWS = fileURLToPath(
	new URL("../../../../src/workflows/index.ts", import.meta.url),
);

/** The real job workflow beside a stand-in for the application workflow. */
const STAND_IN_WORKFLOWS = fileURLToPath(new URL("./workflows.ts", import.meta.url));

/** Events in a history before the server suggests continuing as new, above what most tests reach. */
const HISTORY_LIMIT = 100;

/** How often, and how many times, `waitUntil` looks: 10 seconds in all. */
const POLL_MS = 20;
const POLLS = 500;

/** How long a test really waits for a deadline to pass, in ms. */
const SHORT_WAIT_MS = 1_500;

/** A day, in ms: a deadline no test waits for. */
const DAY_MS = 86_400_000;

/** Credit enough for every stage. */
const CREDIT = egp(10_000).units;

const APPLIED: ApplicationPhase = { name: "analysis", sub: "reading" };
const ANALYZED: ApplicationIdlePhase = { name: "analysis", sub: "analyzed" };
const FLAGGED: ApplicationIdlePhase = { name: "analysis", sub: "flagged" };
const UNREAD: ApplicationIdlePhase = { name: "analysis", sub: "unread" };
const INVITED: ApplicationIdlePhase = { name: "screening", sub: "invited" };
const TO_SCREENING: ApplicationPhase = { name: "screening", sub: "inviting" };

let env: TestWorkflowEnvironment;
let standInBundle: string;
let realBundle: string;

/** What the workflows' code ran, across every test here: the run fails unless it is all of it. */
const coverage = startWorkflowCoverage();

/** A port nothing is listening on, for the dev server's HTTP API. */
async function findFreePort(): Promise<number> {
	const server = createServer();
	await new Promise<void>((resolve) => server.listen(0, resolve));
	const address = server.address();
	if (address === null || typeof address === "string") throw new Error("the port should be known");
	await new Promise((resolve) => server.close(resolve));
	return address.port;
}

/**
 * Sends what the engine sends Temporal's HTTP API (@xhire/common, hosts: http://localhost:7243 in
 * development) to the test's own server instead, so the test never reaches the local stack's:
 *   http://localhost:7243/api/v1/namespaces/… → http://127.0.0.1:53817/api/v1/namespaces/…
 * Every other request goes out as it was.
 */
function redirectTemporalHttp(server: string): void {
	const temporal = HOSTS_BY_ENVIRONMENT.development.temporal.http;
	const send = globalThis.fetch;
	vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
		const url = String(input);
		if (!url.startsWith(temporal)) return send(input, init);
		return send(`${server}${url.slice(temporal.length)}`, init);
	});
}

/** The workflows in this file, bundled and instrumented. */
async function bundle(workflowsPath: string): Promise<string> {
	const options = coverage.augmentBundleOptions({ workflowsPath, ...bundlerOptions });
	const { code } = await bundleWorkflowCode(options);
	return code;
}

beforeAll(async () => {
	const httpPort = await findFreePort();
	env = await TestWorkflowEnvironment.createLocal({
		server: {
			extraArgs: [
				"--http-port",
				String(httpPort),
				"--dynamic-config-value",
				`limit.historyCount.suggestContinueAsNew=${HISTORY_LIMIT}`,
			],
		},
	});
	redirectTemporalHttp(`http://127.0.0.1:${httpPort}`);
	vi.stubEnv("TEMPORAL_API_KEY", "jwt");
	memoryDb();
	[standInBundle, realBundle] = await Promise.all([
		bundle(STAND_IN_WORKFLOWS),
		bundle(REAL_WORKFLOWS),
	]);
});

afterAll(async () => {
	await env.teardown();
	expect(await reportWorkflowCoverage({ coverage, folder: "src/workflows/job" })).toEqual({});
});

/** Waits until `check` holds, in real time, as the run works on the worker beside the test. */
async function waitUntil(check: () => boolean | Promise<boolean>): Promise<void> {
	for (let poll = 0; poll < POLLS; poll++) {
		const held = await check();
		if (held) return;
		await new Promise((resolve) => setTimeout(resolve, POLL_MS));
	}
	throw new Error("waited, and it never happened");
}

/** Runs a worker until `check` is done: the real activities, around the stand-in unless told. */
async function runWorker(
	check: () => Promise<void>,
	{
		activities = real,
		workflowBundle = standInBundle,
	}: { activities?: object; workflowBundle?: string } = {},
): Promise<void> {
	const worker = await Worker.create(
		coverage.augmentWorkerOptionsWithBundle({
			connection: env.nativeConnection,
			taskQueue: TASK_QUEUE,
			workflowBundle: { code: workflowBundle },
			activities,
		}),
	);
	await worker.runUntil(check);
}

/** The job's latest run. */
function jobHandle(jobId: JobId) {
	return env.client.workflow.getHandle(buildMainJobId(jobId));
}

/**
 * The id of the application's workflow, as the job workflow reaches it: through the engine's
 * client, on main's deployment, the local stack's (@/deployment):
 *   0b6f2c9e-… → main:application-0b6f2c9e-…
 */
function buildMainApplicationId(applicationId: ApplicationId): string {
	return buildDeploymentWorkflowId("main", applicationWorkflowId(applicationId));
}

/**
 * The id of the job's workflow, as web and the engine's client reach it, on main's deployment:
 *   7c9e6679-… → main:job-7c9e6679-…
 */
function buildMainJobId(jobId: JobId): string {
	return buildDeploymentWorkflowId("main", jobWorkflowId(jobId));
}

/** The application's latest run. */
function applicationHandle(applicationId: ApplicationId) {
	return env.client.workflow.getHandle(buildMainApplicationId(applicationId));
}

/** Ends the job's run. */
function endRun(jobId: JobId) {
	return jobHandle(jobId).terminate("the test is done");
}

/** The signals a workflow's latest run has received, oldest first; none when it never started. */
async function readSignals(workflowId: string): Promise<{ name: string; input: unknown }[]> {
	const history = await safe(env.client.workflow.getHandle(workflowId).fetchHistory());
	if (history.errored()) return [];
	return (history.unwrap().events ?? []).flatMap((event) => {
		const signalled = event.workflowExecutionSignaledEventAttributes;
		const data = signalled?.input?.payloads?.at(0)?.data;
		if (!signalled?.signalName || !data) return [];
		return [{ name: signalled.signalName, input: JSON.parse(Buffer.from(data).toString()) }];
	});
}

/** How many of this signal the application's latest run has received. */
async function countSignals(applicationId: ApplicationId, name: string): Promise<number> {
	const signals = await readSignals(buildMainApplicationId(applicationId));
	return signals.filter((signal) => signal.name === name).length;
}

/** Credit for the organisation. */
async function grantCredit(orgId: OrgId): Promise<void> {
	await models.transactions.grant({
		orgId,
		actorId: UserIdSchema.parse("user_2Zadmin"),
		amount: CREDIT,
		note: "Pilot",
	});
}

/** A published job with one application nobody has read, and no credit. */
async function buildJobWithoutCredit() {
	const applicationId = await applyToJob({ linkedin: null });
	const { jobId, orgId } = await loadApplication(applicationId);
	return { applicationId, jobId, orgId };
}

/** A published job with one application nobody has read, and credit for every stage. */
async function buildJob() {
	const built = await buildJobWithoutCredit();
	await grantCredit(built.orgId);
	return built;
}

/** Holds the application's analysis charge: released to be read, and being read. */
async function holdAnalysis(applicationId: ApplicationId) {
	const charge = await models.transactions.hold({
		id: newTransactionId(),
		applicationId,
		stage: "analysis",
	});
	if (charge === null) throw new Error("the stage should be held");
	return charge;
}

/** Holds and settles the application's analysis charge, which leaves it analyzed, at rest. */
async function markAnalyzed(applicationId: ApplicationId): Promise<void> {
	const charge = await holdAnalysis(applicationId);
	await models.transactions.settle(charge.id);
}

/** Saves a passing analysis score, finished at `createdAt`, so screening's gate can rank them. */
async function saveScore(applicationId: ApplicationId, createdAt = Date.now()): Promise<void> {
	await models.scores.save({
		applicationId,
		stage: "analysis",
		version: 1,
		score: points(80).units,
		confidence: fraction(0.9).units,
		parts: [],
		flags: [],
		createdAt,
	});
}

/** A job with one application analyzed, not scored, so no round moves it on. */
async function buildAnalyzed() {
	const built = await buildJob();
	await markAnalyzed(built.applicationId);
	return built;
}

/** A job with one application analyzed and scored, so a round moves it on. */
async function buildScored() {
	const built = await buildAnalyzed();
	await saveScore(built.applicationId);
	return built;
}

/** A state at rest, as continue-as-new hands one on, with these changes. */
function buildHandedState(jobId: JobId, changes: Partial<JobRunState> = {}): JobRunState {
	return {
		jobId,
		pendingSignals: [],
		queue: [],
		toSignal: [],
		phaseByApplication: {},
		versionByApplication: {},
		advances: [],
		due: false,
		wakeAt: null,
		...changes,
	};
}

/** Those still queued, each where one who just applied stands. */
function buildQueuedPhases(queue: readonly ApplicationId[]): JobRunState["phaseByApplication"] {
	return Object.fromEntries(queue.map((id) => [id, APPLIED]));
}

/** A run started with this state, as one handed it at continue-as-new. */
function startHanded(jobId: JobId, state: unknown) {
	return env.client.workflow.start(JOB_WORKFLOW, {
		taskQueue: TASK_QUEUE,
		workflowId: buildMainJobId(jobId),
		args: [{ jobId, state }],
	});
}

/** The real activities, with what the run asked of them kept. */
function watchActivities() {
	const asked: RoundAsked[] = [];
	const batches: ApplicationId[][] = [];
	const reads = { count: 0 };
	const activities = {
		...real,
		readJobDbState: async (jobId: JobId) => {
			reads.count += 1;
			return real.readJobDbState(jobId);
		},
		decideNextRound: async (round: RoundAsked) => {
			asked.push(round);
			return real.decideNextRound(round);
		},
		signalApplications: async (args: { applicationIds: readonly ApplicationId[] }) => {
			batches.push([...args.applicationIds]);
			return real.signalApplications(args);
		},
	};
	return { activities, asked, batches, reads };
}

/** A step held open until the test lets it go on, and whether it has been reached. */
function buildGate() {
	const gate = { reached: false, open: () => {} };
	const opened = new Promise<void>((resolve) => {
		gate.open = resolve;
	});
	const pass = async () => {
		gate.reached = true;
		await opened;
	};
	return { gate, pass };
}

describe("the job workflow", () => {
	it("starts an application's workflow when its candidate applies, and stays open", async () => {
		const { applicationId, jobId } = await buildJob();

		await runWorker(async () => {
			await workflows().job.signal(jobId, "applied", { applicationId });
			await waitUntil(async () => (await countSignals(applicationId, "applied")) === 1);
			expect((await jobHandle(jobId).describe()).status.name).toBe("RUNNING");

			const later = await applicant(jobId);
			await workflows().job.signal(jobId, "applied", { applicationId: later });
			await waitUntil(async () => (await countSignals(later, "applied")) === 1);
			await endRun(jobId);
		});
	});

	it("signals an application once when D1 and the signal both name it", async () => {
		const { applicationId, jobId } = await buildJob();

		await runWorker(async () => {
			await workflows().job.signal(jobId, "applied", { applicationId });
			await waitUntil(async () => (await countSignals(applicationId, "applied")) > 0);
			await waitUntilSettled(jobHandle(jobId));
			expect(await countSignals(applicationId, "applied")).toBe(1);
			await endRun(jobId);
		});
	});

	it("signals a large job in batches, every application once", async () => {
		const jobId = newJobId();
		const toSignal = Array.from({ length: SIGNAL_BATCH * 2 + 1 }, newApplicationId);
		const { activities, batches } = watchActivities();

		await runWorker(
			async () => {
				await startHanded(jobId, buildHandedState(jobId, { toSignal }));
				await waitUntil(() => batches.flat().length === toSignal.length);
				await waitUntilSettled(jobHandle(jobId));
				await endRun(jobId);
				const counts = await Promise.all(toSignal.map((id) => countSignals(id, "applied")));
				expect(counts.every((each) => each === 1)).toBe(true);
			},
			{ activities },
		);

		expect(batches.map((batch) => batch.length)).toEqual([SIGNAL_BATCH, SIGNAL_BATCH, 1]);
		expect(batches.flat()).toEqual(toSignal);
	});

	it("takes a phase reached in, staying open with nothing to do", async () => {
		const { applicationId, jobId } = await buildJob();
		const { activities, reads } = watchActivities();

		await runWorker(
			async () => {
				await workflows().job.signal(jobId, "phase-reached", {
					applicationId: newApplicationId(),
					phase: INVITED,
					version: 1,
				});
				await waitUntil(() => reads.count === 1);
				await waitUntil(async () => (await countSignals(applicationId, "applied")) === 1);
				await waitUntilSettled(jobHandle(jobId));
				expect((await jobHandle(jobId).describe()).status.name).toBe("RUNNING");
				await endRun(jobId);
			},
			{ activities },
		);
	});

	it("advances an application that reports it is analyzed, once for each report", async () => {
		const { applicationId, jobId } = await buildScored();

		await runWorker(async () => {
			await workflows().job.signal(jobId, "resume", {});
			await waitUntil(async () => (await countSignals(applicationId, "advance")) === 1);

			await real.signalPhaseReached({ jobId, applicationId, phase: INVITED });
			await real.signalPhaseReached({ jobId, applicationId, phase: ANALYZED });
			await waitUntil(async () => (await countSignals(applicationId, "advance")) === 2);
			await endRun(jobId);
		});
	});

	it("moves on by hand one no round would, writing the move down before sending it", async () => {
		const { applicationId, jobId } = await buildAnalyzed();

		await runWorker(async () => {
			await workflows().job.signal(jobId, "advance-requested", { applicationId });
			await waitUntil(async () => (await countSignals(applicationId, "advance")) === 1);
			await waitUntilSettled(jobHandle(jobId));
			await endRun(jobId);
		});

		expect(await readSignals(buildMainApplicationId(applicationId))).toContainEqual({
			name: "advance",
			input: { from: ANALYZED },
		});
		expect(await real.readJobDbState(jobId)).toMatchObject({
			applications: [{ id: applicationId, phase: TO_SCREENING }],
		});
	});

	it("sends a move by hand once when asked twice before it goes out", async () => {
		const { applicationId, jobId } = await buildAnalyzed();
		const state = buildHandedState(jobId, {
			pendingSignals: [
				{ signal: "advance-requested", payload: { applicationId } },
				{ signal: "advance-requested", payload: { applicationId } },
			],
			phaseByApplication: { [applicationId]: ANALYZED },
		});

		await runWorker(async () => {
			await startHanded(jobId, state);
			await waitUntil(async () => (await countSignals(applicationId, "advance")) === 1);
			await waitUntilSettled(jobHandle(jobId));
			expect(await countSignals(applicationId, "advance")).toBe(1);
			await endRun(jobId);
		});
	});

	it("releases by hand one no round has released", async () => {
		const { applicationId, jobId } = await buildJobWithoutCredit();
		const other = newApplicationId();
		const state = buildHandedState(jobId, {
			pendingSignals: [{ signal: "advance-requested", payload: { applicationId } }],
			queue: [other, applicationId],
			phaseByApplication: buildQueuedPhases([other, applicationId]),
		});

		await runWorker(async () => {
			await startHanded(jobId, state);
			await waitUntil(async () => (await countSignals(applicationId, "applied")) === 1);
			await waitUntilSettled(jobHandle(jobId));
			expect(await countSignals(other, "applied")).toBe(0);
			await endRun(jobId);
		});
	});

	it("forgets a deleted application, signalling it nothing, and runs a round without it", async () => {
		const { applicationId, jobId } = await buildAnalyzed();
		const { activities, asked } = watchActivities();
		const state = buildHandedState(jobId, {
			pendingSignals: [{ signal: "application-deleted", payload: { applicationId } }],
			queue: [applicationId],
			toSignal: [applicationId],
			phaseByApplication: { [applicationId]: ANALYZED },
			versionByApplication: { [applicationId]: 1 },
			advances: [{ applicationId, from: ANALYZED, to: TO_SCREENING }],
		});

		await runWorker(
			async () => {
				await startHanded(jobId, state);
				await waitUntil(() => asked.length === 1);
				await waitUntilSettled(jobHandle(jobId));
				expect(asked.at(0)).toMatchObject({ phaseByReleasedApplication: {}, unreleasedCount: 0 });
				expect(await readSignals(buildMainApplicationId(applicationId))).toEqual([]);
				await endRun(jobId);
			},
			{ activities },
		);
	});

	it("moves on by hand neither one with nowhere to go nor one it does not know", async () => {
		const jobId = newJobId();
		const flagged = newApplicationId();

		await runWorker(async () => {
			await startHanded(
				jobId,
				buildHandedState(jobId, { phaseByApplication: { [flagged]: FLAGGED } }),
			);
			await workflows().job.signal(jobId, "advance-requested", { applicationId: flagged });
			await workflows().job.signal(jobId, "advance-requested", {
				applicationId: newApplicationId(),
			});
			await waitUntilSettled(jobHandle(jobId));
			await endRun(jobId);
		});

		expect(await countSignals(flagged, "advance")).toBe(0);
	});

	it("keeps a report that arrives while its move is sent over where the move leaves it", async () => {
		const { applicationId, jobId } = await buildScored();
		const watched = watchActivities();
		const { gate, pass } = buildGate();
		const activities = {
			...watched.activities,
			advanceApplications: async (args: Parameters<typeof real.advanceApplications>[0]) => {
				await pass();
				return real.advanceApplications(args);
			},
		};

		await runWorker(
			async () => {
				await workflows().job.signal(jobId, "resume", {});
				await waitUntil(() => gate.reached);

				await real.signalPhaseReached({ jobId, applicationId, phase: FLAGGED });
				gate.open();

				await waitUntil(
					() => watched.asked.at(-1)?.phaseByReleasedApplication[applicationId]?.sub === "flagged",
				);
				await endRun(jobId);
			},
			{ activities },
		);
	});

	it("does not send a move decided before its application reported", async () => {
		const { applicationId, jobId } = await buildScored();
		const watched = watchActivities();
		const { gate, pass } = buildGate();
		const activities = {
			...watched.activities,
			decideNextRound: async (round: RoundAsked) => {
				if (watched.asked.length === 0) await pass();
				return watched.activities.decideNextRound(round);
			},
		};

		await runWorker(
			async () => {
				await workflows().job.signal(jobId, "resume", {});
				await waitUntil(() => gate.reached);

				await real.signalPhaseReached({ jobId, applicationId, phase: FLAGGED });
				gate.open();

				await waitUntil(() => watched.asked.length === 2);
				expect(watched.asked.at(-1)?.phaseByReleasedApplication[applicationId]).toEqual(FLAGGED);
				await waitUntilSettled(jobHandle(jobId));
				expect(await countSignals(applicationId, "advance")).toBe(0);
				await endRun(jobId);
			},
			{ activities },
		);
	});

	it("leaves those a round does not release in the queue, reading them once there is credit", async () => {
		const { applicationId, jobId, orgId } = await buildJobWithoutCredit();
		const { activities, asked } = watchActivities();

		await runWorker(
			async () => {
				await workflows().job.signal(jobId, "applied", { applicationId });
				await waitUntil(() => asked.length === 1);
				await waitUntilSettled(jobHandle(jobId));
				expect(await countSignals(applicationId, "applied")).toBe(0);

				await grantCredit(orgId);
				await workflows().job.signal(jobId, "credit-added", {});
				await waitUntil(async () => (await countSignals(applicationId, "applied")) === 1);
				await endRun(jobId);
			},
			{ activities },
		);
	});

	it("runs another round once a candidate kept for more has waited long enough", async () => {
		const { applicationId, jobId } = await buildAnalyzed();
		await saveScore(applicationId, Date.now() - MAX_WAIT_MS + SHORT_WAIT_MS);
		const reading = await Promise.all([applicant(jobId), applicant(jobId), applicant(jobId)]);
		await Promise.all(reading.map(holdAnalysis));
		const { activities, asked } = watchActivities();

		await runWorker(
			async () => {
				await workflows().job.signal(jobId, "resume", {});
				await waitUntil(async () => (await countSignals(applicationId, "advance")) === 1);
				expect(asked).toHaveLength(2);
				await endRun(jobId);
			},
			{ activities },
		);
	});

	it("runs another round at once when that moment has already passed", async () => {
		const { applicationId, jobId } = await buildJob();
		const queue = [applicationId];
		const state = buildHandedState(jobId, {
			queue,
			phaseByApplication: buildQueuedPhases(queue),
			wakeAt: 1,
		});

		await runWorker(async () => {
			await startHanded(jobId, state);
			await waitUntil(async () => (await countSignals(applicationId, "applied")) === 1);
			await endRun(jobId);
		});
	});

	it("takes a signal over waiting out the deadline", async () => {
		const { applicationId, jobId } = await buildJob();
		const queue = [applicationId];
		const state = buildHandedState(jobId, {
			queue,
			phaseByApplication: buildQueuedPhases(queue),
			wakeAt: Date.now() + DAY_MS,
		});

		await runWorker(async () => {
			await startHanded(jobId, state);
			await waitUntilSettled(jobHandle(jobId));
			expect(await countSignals(applicationId, "applied")).toBe(0);

			await workflows().job.signal(jobId, "credit-added", {});
			await waitUntil(async () => (await countSignals(applicationId, "applied")) === 1);
			await endRun(jobId);
		});
	});

	it("drops a payload that is not its signal's", async () => {
		const { applicationId, jobId } = await buildJob();

		await runWorker(async () => {
			await env.client.workflow.signalWithStart(JOB_WORKFLOW, {
				taskQueue: TASK_QUEUE,
				workflowId: buildMainJobId(jobId),
				args: [{ jobId }],
				signal: "applied",
				signalArgs: [{ applicationId: "1" }],
			});
			await waitUntil(async () => (await countSignals(applicationId, "applied")) === 1);
			expect((await jobHandle(jobId).describe()).status.name).toBe("RUNNING");
			await endRun(jobId);
		});
	});

	it("fails for a job that does not exist, signalling nothing", async () => {
		const jobId = newJobId();
		const { activities, batches } = watchActivities();

		await runWorker(
			async () => {
				await workflows().job.signal(jobId, "resume", {});
				await expect(jobHandle(jobId).result()).rejects.toThrow();
			},
			{ activities },
		);

		expect(batches).toEqual([]);
	});
});

describe("a job run terminated, then started again", () => {
	it("signals every application in D1 again, healing any that was terminated too", async () => {
		const { applicationId: terminated, jobId } = await buildJob();
		const live = await applicant(jobId);
		await Promise.all([markAnalyzed(terminated), markAnalyzed(live)]);

		await runWorker(async () => {
			await workflows().job.signal(jobId, "resume", {});
			await waitUntil(async () => (await countSignals(live, "applied")) === 1);
			await waitUntil(async () => (await countSignals(terminated, "applied")) === 1);
			await waitUntilSettled(jobHandle(jobId));
			await endRun(jobId);
			await applicationHandle(terminated).terminate("the test ends it too");

			await workflows().job.signal(jobId, "resume", {});
			await waitUntil(async () => (await countSignals(live, "applied")) === 2);
			await waitUntil(async () => (await countSignals(terminated, "applied")) === 1);
			expect((await applicationHandle(terminated).describe()).status.name).toBe("RUNNING");
			await endRun(jobId);
		});
	});
});

describe("a job run handed a state at continue-as-new", () => {
	it("takes this build's shape as it is, reading nothing from D1", async () => {
		const jobId = newJobId();
		const applicationId = newApplicationId();
		const { activities, reads } = watchActivities();

		await runWorker(
			async () => {
				await startHanded(jobId, buildHandedState(jobId, { toSignal: [applicationId] }));
				await waitUntil(async () => (await countSignals(applicationId, "applied")) === 1);
				await endRun(jobId);
			},
			{ activities },
		);

		expect(reads.count).toBe(0);
	});

	it("applies a signal the last run left pending", async () => {
		const { applicationId, jobId } = await buildJob();
		const state = buildHandedState(jobId, {
			pendingSignals: [{ signal: "applied", payload: { applicationId } }],
		});

		await runWorker(async () => {
			await startHanded(jobId, state);
			await waitUntil(async () => (await countSignals(applicationId, "applied")) === 1);
			await endRun(jobId);
		});
	});

	it("takes one heard from out of the queue, as it is already running", async () => {
		const { applicationId: heard, jobId } = await buildJob();
		const waiting = await applicant(jobId);
		const queue = [heard, waiting];
		const state = buildHandedState(jobId, { queue, phaseByApplication: buildQueuedPhases(queue) });
		const { activities, asked, batches } = watchActivities();

		await runWorker(
			async () => {
				await startHanded(jobId, state);
				await real.signalPhaseReached({ jobId, applicationId: heard, phase: ANALYZED });
				await waitUntil(async () => (await countSignals(waiting, "applied")) === 1);
				await endRun(jobId);
			},
			{ activities },
		);

		expect(asked.at(0)).toEqual({
			jobId,
			phaseByReleasedApplication: { [heard]: ANALYZED },
			unreleasedCount: 1,
		});
		expect(batches.flat()).toEqual([waiting]);
	});

	it("puts one refused a read first in line again", async () => {
		const { applicationId: waiting, jobId } = await buildJob();
		const refused = await applicant(jobId);
		const queue = [waiting];
		const state = buildHandedState(jobId, { queue, phaseByApplication: buildQueuedPhases(queue) });
		const { activities, batches } = watchActivities();

		await runWorker(
			async () => {
				await startHanded(jobId, state);
				await real.signalPhaseReached({ jobId, applicationId: refused, phase: UNREAD });
				await waitUntil(() => batches.flat().length === 2);
				await endRun(jobId);
			},
			{ activities },
		);

		expect(batches.flat()).toEqual([refused, waiting]);
	});

	it("rebuilds from D1 when an older build handed on another shape", async () => {
		const { applicationId, jobId } = await buildJob();
		const { activities, reads } = watchActivities();

		await runWorker(
			async () => {
				await startHanded(jobId, { applicants: 3 });
				await waitUntil(async () => (await countSignals(applicationId, "applied")) === 1);
				await endRun(jobId);
			},
			{ activities },
		);

		expect(reads.count).toBe(1);
	});
});

describe("a job run whose history has grown long", () => {
	it("continues as new at rest, carrying its state instead of reading D1 again", async () => {
		const { applicationId, jobId } = await buildJob();
		const { activities, reads } = watchActivities();

		await runWorker(
			async () => {
				await workflows().job.signal(jobId, "resume", {});
				await waitUntil(async () => (await countSignals(applicationId, "applied")) === 1);
				const { runId: firstRunId } = await jobHandle(jobId).describe();

				/** A run continues as new only at rest, so each round is let finish before the next. */
				await waitUntil(async () => {
					await workflows().job.signal(jobId, "credit-added", {});
					await waitUntilSettled(jobHandle(jobId));
					const { runId } = await jobHandle(jobId).describe();
					return runId !== firstRunId;
				});

				const later = await applicant(jobId);
				await workflows().job.signal(jobId, "applied", { applicationId: later });
				await waitUntil(async () => (await countSignals(later, "applied")) === 1);
				await endRun(jobId);
			},
			{ activities },
		);

		expect(reads.count).toBe(1);
	});
});

describe("a job and its applications in step", () => {
	it("ignores a report no newer than what its fresh run read from D1", async () => {
		const { applicationId, jobId } = await buildAnalyzed();
		await models.applications.recordPhaseReported(applicationId);
		await models.applications.recordPhaseReported(applicationId);
		const { activities, asked } = watchActivities();
		const report = (version: number) =>
			workflows().job.signal(jobId, "phase-reached", { applicationId, phase: FLAGGED, version });

		await runWorker(
			async () => {
				await workflows().job.signal(jobId, "resume", {});
				await waitUntil(() => asked.length === 1);
				expect(asked.at(-1)?.phaseByReleasedApplication[applicationId]).toEqual(ANALYZED);

				await report(2);
				await workflows().job.signal(jobId, "credit-added", {});
				await waitUntil(() => asked.length === 2);
				expect(asked.at(-1)?.phaseByReleasedApplication[applicationId]).toEqual(ANALYZED);

				await report(3);
				await waitUntil(() => asked.length === 3);
				expect(asked.at(-1)?.phaseByReleasedApplication[applicationId]).toEqual(FLAGGED);
				await endRun(jobId);
			},
			{ activities },
		);
	});

	it("lets a report sent while its fresh run reads D1 land on what it read", async () => {
		const { applicationId, jobId } = await buildAnalyzed();
		const watched = watchActivities();
		const { gate, pass } = buildGate();
		const activities = {
			...watched.activities,
			readJobDbState: async (id: JobId) => {
				const dbState = await real.readJobDbState(id);
				await pass();
				return dbState;
			},
		};

		await runWorker(
			async () => {
				await workflows().job.signal(jobId, "resume", {});
				await waitUntil(() => gate.reached);

				await real.signalPhaseReached({ jobId, applicationId, phase: FLAGGED });
				gate.open();

				await waitUntil(() => watched.asked.length > 0);
				expect(watched.asked.at(-1)?.phaseByReleasedApplication[applicationId]).toEqual(FLAGGED);
				await endRun(jobId);
			},
			{ activities },
		);
	});

	it("does not give away the seat of one told to move who has written nothing yet", async () => {
		const { applicationId, jobId } = await buildScored();
		const { activities, asked } = watchActivities();

		await runWorker(
			async () => {
				await workflows().job.signal(jobId, "resume", {});
				await waitUntil(async () => (await countSignals(applicationId, "advance")) === 1);
				await waitUntilSettled(jobHandle(jobId));
				await endRun(jobId);

				await workflows().job.signal(jobId, "resume", {});
				await waitUntil(() => asked.length === 2);
				expect(asked.at(-1)?.phaseByReleasedApplication[applicationId]).toEqual(TO_SCREENING);
				await waitUntilSettled(jobHandle(jobId));
				expect(await countSignals(applicationId, "advance")).toBe(1);
				await endRun(jobId);
			},
			{ activities },
		);
	});

	it("waits on the application again once it reports, as where the move left it", async () => {
		const { applicationId, jobId } = await buildScored();

		await runWorker(async () => {
			await workflows().job.signal(jobId, "resume", {});
			await waitUntil(async () => (await countSignals(applicationId, "advance")) === 1);

			await real.signalPhaseReached({ jobId, applicationId, phase: ANALYZED });

			await waitUntil(async () => (await countSignals(applicationId, "advance")) === 2);
			await endRun(jobId);
		});

		expect(await real.readJobDbState(jobId)).toMatchObject({
			applications: [{ id: applicationId, version: 1 }],
		});
	});

	it("hears again from a live, real application at rest when its run is restarted", async () => {
		const { applicationId, jobId } = await buildAnalyzed();
		const readReports = async () => {
			const signals = await readSignals(buildMainJobId(jobId));
			return signals.filter((signal) => signal.name === "phase-reached");
		};

		await runWorker(
			async () => {
				await workflows().job.signal(jobId, "resume", {});
				await waitUntil(async () => (await readReports()).length === 1);
				expect((await readReports()).at(0)?.input).toEqual({
					applicationId,
					phase: ANALYZED,
					version: 1,
				});
				await waitUntilSettled(jobHandle(jobId));
				await endRun(jobId);

				await workflows().job.signal(jobId, "resume", {});
				await waitUntil(async () => (await readReports()).length === 1);
				expect((await readReports()).at(0)?.input).toEqual({
					applicationId,
					phase: ANALYZED,
					version: 2,
				});
				expect((await applicationHandle(applicationId).describe()).status.name).toBe("RUNNING");
				await endRun(jobId);
				await applicationHandle(applicationId).terminate("the test is done");
			},
			{ workflowBundle: realBundle },
		);
	});
});
