import { fileURLToPath } from "node:url";
import { ApplicationFailure } from "@temporalio/activity";
import { TestWorkflowEnvironment } from "@temporalio/testing";
import { bundleWorkflowCode, Worker } from "@temporalio/worker";
import { application as applyToJob, memoryDb } from "@test/db";
import {
	type ApplicationId,
	ApplicationIdSchema,
	egp,
	type JobId,
	JobIdSchema,
	newApplicationId,
	newJobId,
	newTransactionId,
	UserIdSchema,
} from "@xhire/common";
import { models } from "@xhire/db/node";
import {
	APPLICATION_WORKFLOW,
	applicationWorkflowId,
	JOB_SIGNALS,
	JOB_WORKFLOW,
	type JobSignal,
	type JobSignalPayload,
	jobWorkflowId,
} from "@xhire/workflows";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import * as real from "@/activities";
import { loadApplication } from "@/activities/application";
import type { JobDbState } from "@/activities/job";
import { bundlerOptions } from "@/bundler";
import { type RoundAsked, SIGNAL_BATCH } from "@/workflows/job/state";

const WORKFLOWS = fileURLToPath(new URL("../../../../src/workflows/index.ts", import.meta.url));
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

/** One day, in ms. */
const DAY_MS = 86_400_000;

/** How often, and how many times, `waitUntil` looks. */
const POLL_MS = 20;
const POLLS = 200;

/** Waits until `check` holds, in real time, as the run works on the worker beside the test. */
async function waitUntil(check: () => boolean): Promise<void> {
	for (let poll = 0; poll < POLLS && !check(); poll++)
		await new Promise((resolve) => setTimeout(resolve, POLL_MS));
	expect(check()).toBe(true);
}

/** What D1 holds of these applications, each still being read, released or not. */
function buildDbState(applicationIds: ApplicationId[], released = false): JobDbState {
	return {
		applications: applicationIds.map((id) => ({
			id,
			phase: { name: "analysis", sub: "reading" },
			released,
			version: 0,
		})),
	};
}

/** Where advancing one analyzed leaves them. */
const TO_SCREENING = { name: "screening", sub: "inviting" } as const;

/** Those analyzed, each advanced: the job's rounds, as far as the run can tell. */
function advanceAnalyzed(phases: Readonly<Record<string, { name: string; sub: string }>>) {
	return Object.entries(phases).flatMap(([id, phase]) => {
		if (phase.name !== "analysis" || phase.sub !== "analyzed") return [];
		const from = { name: "analysis", sub: "analyzed" } as const;
		return [{ applicationId: ApplicationIdSchema.parse(id), from, to: TO_SCREENING }];
	});
}

/** The job's activities stubbed: D1 holding `applicationIds`, every unread read, and every batch kept. */
function stub(applicationIds: ApplicationId[] = []) {
	const batches: string[][] = [];
	const advanced: string[] = [];
	const current = buildDbState(applicationIds);
	const dbState = { current, reads: 0 };
	const rounds = { count: 0, wakeAts: [] as (number | null)[] };
	const activities = {
		...real,
		readJobDbState: async () => {
			dbState.reads += 1;
			return dbState.current;
		},
		decideNextRound: async (asked: Parameters<typeof real.decideNextRound>[0]) => {
			rounds.count += 1;
			return {
				releaseCount: asked.unreleasedCount,
				advances: advanceAnalyzed(asked.phaseByReleasedApplication),
				wakeAt: rounds.wakeAts.shift() ?? null,
			};
		},
		signalApplications: async (args: { applicationIds: readonly string[] }) => {
			batches.push([...args.applicationIds]);
		},
		advanceApplications: async (args: { advances: readonly { applicationId: string }[] }) => {
			advanced.push(...args.advances.map(({ applicationId }) => applicationId));
		},
	};
	return {
		activities,
		advanced,
		batches,
		dbState,
		rounds,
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
function sendSignal(jobId: JobId, signal: JobSignal, payload: unknown) {
	return env.client.workflow.signalWithStart(JOB_WORKFLOW, {
		taskQueue: TASK_QUEUE,
		workflowId: jobWorkflowId(jobId),
		args: [{ jobId }],
		signal,
		signalArgs: [payload],
	});
}

/**
 * Ends a run once it has nothing in flight: one ended with an activity still running keeps the test
 * server from skipping time for every later test.
 */
async function finish(
	handle: Pick<Awaited<ReturnType<typeof sendSignal>>, "describe" | "terminate">,
): Promise<void> {
	for (let poll = 0; poll < POLLS; poll++) {
		const { raw } = await handle.describe();
		if (!raw.pendingWorkflowTask && !raw.pendingActivities?.length) break;
		await new Promise((resolve) => setTimeout(resolve, POLL_MS));
	}
	await handle.terminate("the test is done");
}

/** A run started with this state, as one handed it at continue-as-new. */
function startHanded(jobId: JobId, state: unknown) {
	return env.client.workflow.start(JOB_WORKFLOW, {
		taskQueue: TASK_QUEUE,
		workflowId: jobWorkflowId(jobId),
		args: [{ jobId, state }],
	});
}

describe("the job workflow", () => {
	it("starts an application's workflow when its candidate applies, and stays open", async () => {
		const { activities, signalled } = stub();
		const jobId = newJobId();
		const applicationId = newApplicationId();

		await runWorker(activities, async () => {
			const handle = await sendSignal(jobId, "applied", { applicationId });
			await waitUntil(() => signalled().length === 1);
			expect(signalled()).toEqual([applicationId]);
			expect((await handle.describe()).status.name).toBe("RUNNING");

			const later = newApplicationId();
			await handle.signal("applied", { applicationId: later });
			await waitUntil(() => signalled().length === 2);
			expect(signalled()).toEqual([applicationId, later]);
			await finish(handle);
		});
	});

	it("signals an application once when D1 and the signal both name it", async () => {
		const applicationId = newApplicationId();
		const { activities, signalled } = stub([applicationId]);

		await runWorker(activities, async () => {
			const handle = await sendSignal(newJobId(), "applied", { applicationId });
			await waitUntil(() => signalled().length > 0);
			await finish(handle);
		});

		expect(signalled()).toEqual([applicationId]);
	});

	it("signals a large job in batches, every application once", async () => {
		const applicationIds = Array.from({ length: SIGNAL_BATCH * 2 + 1 }, newApplicationId);
		const { activities, batches, signalled } = stub(applicationIds);

		await runWorker(activities, async () => {
			const handle = await sendSignal(newJobId(), "resume", {});
			await waitUntil(() => signalled().length === applicationIds.length);
			await finish(handle);
		});

		expect(batches.map((batch) => batch.length)).toEqual([SIGNAL_BATCH, SIGNAL_BATCH, 1]);
		expect(signalled()).toEqual(applicationIds);
	});

	it("takes a phase reached in, staying open with nothing to do", async () => {
		const { activities, signalled, dbState } = stub();
		const applicationId = newApplicationId();

		await runWorker(activities, async () => {
			const handle = await sendSignal(newJobId(), "phase-reached", {
				applicationId,
				phase: { name: "screening", sub: "invited" },
				version: 1,
			});
			await waitUntil(() => dbState.reads === 1);
			const later = newApplicationId();
			await handle.signal("applied", { applicationId: later });
			await waitUntil(() => signalled().length === 1);
			expect(signalled()).toEqual([later]);
			expect((await handle.describe()).status.name).toBe("RUNNING");
			await finish(handle);
		});
	});

	it("advances an application that reports it is analyzed, once for each report", async () => {
		const { activities, advanced } = stub();
		const applicationId = newApplicationId();
		const analyzed = { applicationId, phase: { name: "analysis", sub: "analyzed" } };

		await runWorker(activities, async () => {
			const handle = await sendSignal(newJobId(), "phase-reached", { ...analyzed, version: 1 });
			await waitUntil(() => advanced.length === 1);
			expect(advanced).toEqual([applicationId]);

			const invited = { applicationId, phase: { name: "screening", sub: "invited" }, version: 2 };
			await handle.signal("phase-reached", invited);
			await handle.signal("phase-reached", { ...analyzed, version: 3 });
			await waitUntil(() => advanced.length === 2);
			await finish(handle);
		});
	});

	/** A step held open until the test lets it finish, and whether it has been reached. */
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

	const FLAGGED_PHASE = { name: "analysis", sub: "flagged" } as const;
	const ANALYZED_PHASE = { name: "analysis", sub: "analyzed" } as const;

	it("keeps a report that arrives while its move is sent over where the move leaves it", async () => {
		const { activities } = stub();
		const applicationId = newApplicationId();
		const { gate, pass } = buildGate();
		const asked: RoundAsked[] = [];
		const held = {
			...activities,
			decideNextRound: async (round: RoundAsked) => {
				asked.push(round);
				return activities.decideNextRound(round);
			},
			advanceApplications: pass,
		};

		await runWorker(held, async () => {
			const handle = await sendSignal(newJobId(), "phase-reached", {
				applicationId,
				phase: ANALYZED_PHASE,
				version: 1,
			});
			await waitUntil(() => gate.reached);

			await handle.signal("phase-reached", { applicationId, phase: FLAGGED_PHASE, version: 2 });
			gate.open();

			await waitUntil(
				() => asked.at(-1)?.phaseByReleasedApplication[applicationId]?.sub === "flagged",
			);
			await finish(handle);
		});
	});

	it("does not send a move decided before its application reported", async () => {
		const { activities, advanced } = stub();
		const applicationId = newApplicationId();
		const { gate, pass } = buildGate();
		const asked: RoundAsked[] = [];
		const held = {
			...activities,
			decideNextRound: async (round: RoundAsked) => {
				asked.push(round);
				if (asked.length === 1) await pass();
				return activities.decideNextRound(round);
			},
		};

		await runWorker(held, async () => {
			const handle = await sendSignal(newJobId(), "phase-reached", {
				applicationId,
				phase: ANALYZED_PHASE,
				version: 1,
			});
			await waitUntil(() => gate.reached);

			await handle.signal("phase-reached", { applicationId, phase: FLAGGED_PHASE, version: 2 });
			gate.open();

			await waitUntil(() => asked.length === 2);
			expect(asked.at(-1)?.phaseByReleasedApplication[applicationId]).toEqual(FLAGGED_PHASE);
			await finish(handle);
		});

		expect(advanced).toEqual([]);
	});

	it("leaves those a round does not release in the queue, reading them in a later round", async () => {
		const { activities, signalled, rounds } = stub();
		const held = {
			...activities,
			decideNextRound: async (asked: Parameters<typeof real.decideNextRound>[0]) => {
				rounds.count += 1;
				return {
					releaseCount: rounds.count > 1 ? asked.unreleasedCount : 0,
					advances: [],
					wakeAt: null,
				};
			},
		};
		const applicationId = newApplicationId();

		await runWorker(held, async () => {
			const handle = await sendSignal(newJobId(), "applied", { applicationId });
			await waitUntil(() => rounds.count === 1);
			expect(signalled()).toEqual([]);

			await handle.signal("credit-added", {});
			await waitUntil(() => signalled().length === 1);
			expect(signalled()).toEqual([applicationId]);
			await finish(handle);
		});
	});

	it("runs another round once a candidate kept for more has waited long enough", async () => {
		const { activities, rounds } = stub();
		rounds.wakeAts.push((await env.currentTimeMs()) + DAY_MS);

		await runWorker(activities, async () => {
			const handle = await sendSignal(newJobId(), "resume", {});
			await waitUntil(() => rounds.count === 1);
			await env.sleep(DAY_MS * 2);
			await waitUntil(() => rounds.count === 2);
			await finish(handle);
		});
	});

	it("runs another round at once when that moment has already passed", async () => {
		const { activities, rounds } = stub();
		rounds.wakeAts.push(1);

		await runWorker(activities, async () => {
			const handle = await sendSignal(newJobId(), "resume", {});
			await waitUntil(() => rounds.count === 2);
			await finish(handle);
		});
	});

	it("takes a signal over waiting out the deadline", async () => {
		const { activities, rounds } = stub();
		rounds.wakeAts.push((await env.currentTimeMs()) + DAY_MS);

		await runWorker(activities, async () => {
			const handle = await sendSignal(newJobId(), "resume", {});
			await waitUntil(() => rounds.count === 1);
			await handle.signal("credit-added", {});
			await waitUntil(() => rounds.count === 2);
			await finish(handle);
		});
	});

	it("drops a payload that is not its signal's", async () => {
		const { activities, signalled, dbState } = stub();

		await runWorker(activities, async () => {
			const handle = await sendSignal(newJobId(), "applied", { applicationId: "1" });
			await waitUntil(() => dbState.reads === 1);
			const applicationId = newApplicationId();
			await handle.signal("applied", { applicationId });
			await waitUntil(() => signalled().length === 1);
			expect(signalled()).toEqual([applicationId]);
			await finish(handle);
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
			const handle = await sendSignal(newJobId(), "resume", {});
			await expect(handle.result()).rejects.toThrow();
		});

		expect(signalled()).toEqual([]);
	});
});

describe("a job run terminated, then started again", () => {
	it("signals every application in D1 again, healing any that was terminated too", async () => {
		const first = newApplicationId();
		const second = newApplicationId();
		const { activities, signalled, dbState } = stub();
		const jobId = newJobId();

		await runWorker(activities, async () => {
			const handle = await sendSignal(jobId, "applied", { applicationId: first });
			await waitUntil(() => signalled().length === 1);
			await handle.terminate("the test restarts it");
			dbState.current = buildDbState([first, second], true);

			const restarted = await sendSignal(jobId, "resume", {});
			await waitUntil(() => signalled().length === 3);
			await finish(restarted);
		});

		expect(signalled()).toEqual([first, first, second]);
	});
});

describe("a job run handed a state at continue-as-new", () => {
	it("takes this build's shape as it is, reading nothing from D1", async () => {
		const { activities, signalled, dbState } = stub();
		const jobId = newJobId();
		const applicationId = newApplicationId();

		await runWorker(activities, async () => {
			const handle = await startHanded(jobId, {
				jobId,
				pendingSignals: [],
				queue: [],
				toSignal: [applicationId],
				phaseByApplication: {},
				versionByApplication: {},
				advances: [],
				due: false,
				wakeAt: null,
			});
			await waitUntil(() => signalled().length === 1);
			await finish(handle);
		});

		expect(dbState.reads).toBe(0);
		expect(signalled()).toEqual([applicationId]);
	});

	it("applies a signal the last run left pending", async () => {
		const { activities, signalled, rounds } = stub();
		const jobId = newJobId();
		const applicationId = newApplicationId();

		await runWorker(activities, async () => {
			const handle = await startHanded(jobId, {
				jobId,
				pendingSignals: [{ signal: "applied", payload: { applicationId } }],
				queue: [],
				toSignal: [],
				phaseByApplication: {},
				versionByApplication: {},
				advances: [],
				due: false,
				wakeAt: null,
			});
			await waitUntil(() => signalled().length === 1);
			expect(rounds.count).toBe(1);
			await finish(handle);
		});

		expect(signalled()).toEqual([applicationId]);
	});

	it("rebuilds from D1 when an older build handed on another shape", async () => {
		const applicationId = newApplicationId();
		const { activities, signalled, dbState } = stub([applicationId]);

		await runWorker(activities, async () => {
			const handle = await startHanded(newJobId(), { applicants: 3 });
			await waitUntil(() => signalled().length === 1);
			await finish(handle);
		});

		expect(dbState.reads).toBe(1);
		expect(signalled()).toEqual([applicationId]);
	});
});

/**
 * The job and its applications together: both workflows, their activities and D1 are the real ones, with
 * Temporal's HTTP API, which the activities reach it by, served by the test server. Only deciding a round
 * is stubbed, as its rules are tested on their own (selection.test.ts) and need a job's whole history.
 */
describe("a job and its applications in step", () => {
	const ANALYZED = { name: "analysis", sub: "analyzed" } as const;
	const FLAGGED = { name: "analysis", sub: "flagged" } as const;

	/** Credit enough for every stage. */
	const CREDIT = egp(10_000).units;

	/** A signal as the activities send it over the HTTP API. */
	const SignalBodySchema = z.looseObject({ signalInput: z.array(z.unknown()).length(1) });

	/** Where a signal is going, from its URL: …/workflows/job-7c9e…/signal-with-start/applied. */
	const SIGNAL_URL = /\/workflows\/(job|application)-([^/]+)\/signal-with-start\/([^/]+)$/;

	beforeAll(() => {
		memoryDb();
	});

	beforeEach(() => {
		vi.stubEnv("TEMPORAL_HTTP_URL", "http://localhost:7243");
		vi.stubEnv("TEMPORAL_API_KEY", "jwt");
	});

	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllEnvs();
	});

	/** An application read and paid for, which rests until its job moves it on. */
	async function buildAnalyzed() {
		const applicationId = await applyToJob({ linkedin: null });
		const { jobId, orgId } = await loadApplication(applicationId);
		await models.transactions.grant({
			orgId,
			actorId: UserIdSchema.parse("user_2Zadmin"),
			amount: CREDIT,
			note: "Pilot",
		});
		const charge = await models.transactions.hold({
			id: newTransactionId(),
			applicationId,
			stage: "analysis",
		});
		if (charge === null) throw new Error("the stage should be held");
		await models.transactions.settle(charge.id);
		return { applicationId, jobId };
	}

	/**
	 * Serves the activities' signals from the test server, keeping the reports and advances they send.
	 * With `applications: "drop"`, signals to applications go nowhere: no application's workflow runs, as
	 * when one has been told to move but has not written anything yet.
	 */
	function routeSignals({ applications }: { applications: "run" | "drop" }) {
		const reports: JobSignalPayload<"phase-reached">[] = [];
		const advances: unknown[] = [];
		vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
			const [, kind, id, signal] = SIGNAL_URL.exec(String(url)) ?? [];
			if (kind === undefined || id === undefined || signal === undefined)
				throw new Error(`Not a signal: ${String(url)}`);
			const [input] = SignalBodySchema.parse(JSON.parse(String(init?.body))).signalInput;
			if (kind === "job") {
				reports.push(JOB_SIGNALS["phase-reached"].parse(input));
				await sendSignal(JobIdSchema.parse(id), "phase-reached", input);
				return Response.json({ runId: "run" });
			}
			if (signal === "advance") advances.push(input);
			if (applications === "drop") return Response.json({ runId: "run" });
			const applicationId = ApplicationIdSchema.parse(id);
			await env.client.workflow.signalWithStart(APPLICATION_WORKFLOW, {
				taskQueue: TASK_QUEUE,
				workflowId: applicationWorkflowId(applicationId),
				args: [{ applicationId }],
				signal,
				signalArgs: [input],
			});
			return Response.json({ runId: "run" });
		});
		return { reports, advances };
	}

	/** The real activities, every round kept; a round moves on those analyzed only with `advancing`. */
	function buildActivities({ advancing }: { advancing: boolean }) {
		const rounds: RoundAsked[] = [];
		const activities = {
			...real,
			decideNextRound: async (asked: RoundAsked) => {
				rounds.push(asked);
				return {
					releaseCount: asked.unreleasedCount,
					advances: advancing ? advanceAnalyzed(asked.phaseByReleasedApplication) : [],
					wakeAt: null,
				};
			},
		};
		return { activities, rounds };
	}

	it("ignores a report no newer than what its fresh run read from D1", async () => {
		routeSignals({ applications: "drop" });
		const { applicationId, jobId } = await buildAnalyzed();
		await models.applications.recordPhaseReported(applicationId);
		await models.applications.recordPhaseReported(applicationId);
		const { activities, rounds } = buildActivities({ advancing: false });

		await runWorker(activities, async () => {
			const handle = await sendSignal(jobId, "resume", {});
			await waitUntil(() => rounds.length === 1);
			expect(rounds.at(-1)?.phaseByReleasedApplication[applicationId]).toEqual(ANALYZED);

			await handle.signal("phase-reached", { applicationId, phase: FLAGGED, version: 2 });
			await handle.signal("credit-added", {});
			await waitUntil(() => rounds.length === 2);
			expect(rounds.at(-1)?.phaseByReleasedApplication[applicationId]).toEqual(ANALYZED);

			await handle.signal("phase-reached", { applicationId, phase: FLAGGED, version: 3 });
			await waitUntil(() => rounds.length === 3);
			expect(rounds.at(-1)?.phaseByReleasedApplication[applicationId]).toEqual(FLAGGED);
			await finish(handle);
		});
	});

	it("lets a report sent while its fresh run reads D1 land on what it read", async () => {
		routeSignals({ applications: "drop" });
		const { applicationId, jobId } = await buildAnalyzed();
		const built = buildActivities({ advancing: false });
		const reading = { started: false, finish: () => {} };
		const finished = new Promise<void>((resolve) => {
			reading.finish = resolve;
		});
		const activities = {
			...built.activities,
			readJobDbState: async (id: JobId) => {
				const dbState = await real.readJobDbState(id);
				reading.started = true;
				await finished;
				return dbState;
			},
		};

		await runWorker(activities, async () => {
			const handle = await sendSignal(jobId, "resume", {});
			await waitUntil(() => reading.started);

			await handle.signal("phase-reached", { applicationId, phase: FLAGGED, version: 1 });
			reading.finish();

			await waitUntil(() => built.rounds.length > 0);
			expect(built.rounds.at(-1)?.phaseByReleasedApplication[applicationId]).toEqual(FLAGGED);
			await finish(handle);
		});
	});

	it("does not give away the seat of one told to move who has written nothing yet", async () => {
		const { advances } = routeSignals({ applications: "drop" });
		const { applicationId, jobId } = await buildAnalyzed();
		const { activities, rounds } = buildActivities({ advancing: true });

		await runWorker(activities, async () => {
			const first = await sendSignal(jobId, "resume", {});
			await waitUntil(() => advances.length === 1);
			await finish(first);

			const restarted = await sendSignal(jobId, "resume", {});
			await waitUntil(() => rounds.length === 2);
			expect(rounds.at(-1)?.phaseByReleasedApplication[applicationId]).toEqual(TO_SCREENING);
			await finish(restarted);
			expect(advances).toHaveLength(1);
		});
	});

	it("waits on the application again once it reports, as where the move left it", async () => {
		const { advances } = routeSignals({ applications: "drop" });
		const { applicationId, jobId } = await buildAnalyzed();
		const { activities } = buildActivities({ advancing: true });

		await runWorker(activities, async () => {
			const handle = await sendSignal(jobId, "resume", {});
			await waitUntil(() => advances.length === 1);

			// Its charge was refused, say, so it came back to where it was seen.
			await real.signalPhaseReached({ jobId, applicationId, phase: ANALYZED });

			await waitUntil(() => advances.length === 2);
			await finish(handle);
		});

		expect(await real.readJobDbState(jobId)).toMatchObject({
			applications: [{ id: applicationId, version: 1 }],
		});
	});

	it("hears again from a live application at rest when its run is restarted", async () => {
		const { reports } = routeSignals({ applications: "run" });
		const { applicationId, jobId } = await buildAnalyzed();
		const { activities } = buildActivities({ advancing: false });
		const live = env.client.workflow.getHandle(applicationWorkflowId(applicationId));

		await runWorker(activities, async () => {
			const first = await sendSignal(jobId, "resume", {});
			await waitUntil(() => reports.length === 1);
			expect(reports.at(0)).toEqual({ applicationId, phase: ANALYZED, version: 1 });
			await finish(first);

			const restarted = await sendSignal(jobId, "resume", {});
			await waitUntil(() => reports.length === 2);
			expect(reports.at(1)).toEqual({ applicationId, phase: ANALYZED, version: 2 });
			expect((await live.describe()).status.name).toBe("RUNNING");
			await finish(restarted);
			await finish(live);
		});
	});
});
