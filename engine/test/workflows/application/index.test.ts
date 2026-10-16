import { fileURLToPath } from "node:url";
import { TestWorkflowEnvironment } from "@temporalio/testing";
import { bundleWorkflowCode, Worker } from "@temporalio/worker";
import { document } from "@test/cv/fixtures";
import { brief, profile } from "@test/linkedin/fixtures";
import type { Screening } from "@xhire/db/node";
import { APPLICATION_SIGNAL, APPLICATION_WORKFLOW, applicationWorkflowId } from "@xhire/workflows";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import * as real from "@/activities";
import type { Applicant } from "@/activities/application";
import { bundlerOptions } from "@/bundler";

const WORKFLOWS = fileURLToPath(new URL("../../../src/workflows/index.ts", import.meta.url));
const TASK_QUEUE = "test";

type Activities = typeof real;

/**
 * An in-process Temporal test server with a skippable clock, and the workflows bundled once
 * for every test in the file.
 */
let env: TestWorkflowEnvironment;
let code: string;

beforeAll(async () => {
	env = await TestWorkflowEnvironment.createTimeSkipping();
	({ code } = await bundleWorkflowCode({ workflowsPath: WORKFLOWS, ...bundlerOptions }));
});

afterAll(async () => {
	await env.teardown();
});

/** The application the stubs read: a senior backend job, and a candidate with a LinkedIn. */
function applicant(applicationId: string, linkedin: string | null = "sara-ahmed"): Applicant {
	return { applicationId, brief, linkedin, experienceYears: 5, cv: "cvs/user_2Z/cv.pdf" };
}

/** What the stub reads of the CV. */
const cv = document("Sara Ahmed\nSenior Backend Engineer at Paymob, 2022 to present");

/** Clef's answers about the profile: it agrees with the CV. */
const answers = {
	"timeline-match": { consistent: 1 },
	"titles-match": { consistent: 0.9, "minor-differences": 0.1 },
};

/** Clef's answers about the CV: a senior backend engineer, still growing, with no gap. */
const cvAnswers = {
	experience: { work: 1 },
	"experience-relevance": { "same-role": 1 },
	accomplishments: { "measured-outcomes": 0.7, "some-outcomes": 0.3 },
	growth: { steady: 1 },
	gap: { none: 1 },
	seniority: { senior: 0.8, mid: 0.2 },
};

/** The activities that screen the CV, which run side by side with LinkedIn's. */
const CV_ACTIVITIES = new Set(["readCv", "judgeCv"]);

/** Screening saves one report per source: LinkedIn's and the CV's. */
const SOURCES = 2;

/** The report saved for one source. */
function report(saved: readonly Screening[], source: Screening["source"]) {
	return saved.find((screening) => screening.source === source)?.report;
}

/**
 * Every activity stubbed, none reaching a real service, with `overrides` for the test; the
 * calls each got, and the screenings saved, are recorded. `allSaved` settles once every
 * source's report is saved, which is when a test may look.
 */
function stub(overrides: Partial<Activities> = {}) {
	const calls: string[] = [];
	const saved: Screening[] = [];
	let settle = () => {};
	const allSaved = new Promise<void>((resolve) => {
		settle = resolve;
	});
	const activities: Activities = {
		...real,
		loadApplication: async (applicationId) => applicant(applicationId),
		readCv: async () => cv,
		judgeCv: async () => ({ answers: cvAnswers, read: "the CV Clef read" }),
		scrapeLinkedinProfile: async () => profile(),
		scrapeLinkedinPosts: async () => [],
		scrapeLinkedinComments: async () => [],
		judgeLinkedin: async () => ({ answers, read: "the text Clef read" }),
		saveScreening: async (screening) => {
			saved.push(screening);
			if (saved.length === SOURCES) settle();
		},
		...overrides,
	};
	const recorded = Object.fromEntries(
		Object.entries(activities).map(([name, activity]) => [
			name,
			(...args: unknown[]) => {
				calls.push(name);
				return Reflect.apply(activity, undefined, args);
			},
		]),
	);
	return { activities: recorded, calls, saved, allSaved };
}

/**
 * Runs the application workflow on a worker with these activities, reached as web reaches it:
 * signalWithStart with `event`. `check` runs once it is started; the run is then ended.
 */
async function run(
	activities: object,
	event: unknown,
	check: (handle: Awaited<ReturnType<typeof start>>) => Promise<void>,
) {
	const worker = await Worker.create({
		connection: env.nativeConnection,
		taskQueue: TASK_QUEUE,
		workflowBundle: { code },
		activities,
	});
	await worker.runUntil(async () => {
		const handle = await start(event);
		await check(handle);
		await handle.terminate("the test is done");
	});
}

/** signalWithStart, as @xhire/workflows/client sends it over the HTTP API. */
function start(event: unknown) {
	const applicationId = crypto.randomUUID();
	return env.client.workflow.signalWithStart(APPLICATION_WORKFLOW, {
		taskQueue: TASK_QUEUE,
		workflowId: applicationWorkflowId(applicationId),
		args: [{ applicationId }],
		signal: APPLICATION_SIGNAL,
		signalArgs: [event],
	});
}

/** How often, and how many times, `idle` reads the run's history. */
const POLL_MS = 50;
const POLLS = 100;

type History = Awaited<ReturnType<Awaited<ReturnType<typeof start>>["fetchHistory"]>>;
type HistoryEvent = NonNullable<History["events"]>[number];

/** The ids of the history's events of one kind, in order. */
function ids(history: History, kind: (event: HistoryEvent) => unknown): number[] {
	return (history.events ?? [])
		.filter((event) => kind(event))
		.map(({ eventId }) => Number(eventId));
}

/**
 * Whether the run has gone idle within POLLS reads of its history: every signal handled by a
 * completed workflow task, and nothing pending, neither an activity nor a workflow task.
 * Read from history, not asked of the run: no query (AGENTS.md, "Temporal").
 */
async function idle(handle: Awaited<ReturnType<typeof start>>): Promise<boolean> {
	for (let poll = 0; poll < POLLS; poll++) {
		const history = await handle.fetchHistory();
		const signals = ids(history, (event) => event.workflowExecutionSignaledEventAttributes);
		const tasksScheduled = ids(history, (event) => event.workflowTaskScheduledEventAttributes);
		const tasksCompleted = ids(history, (event) => event.workflowTaskCompletedEventAttributes);
		const activities = ids(history, (event) => event.activityTaskScheduledEventAttributes);
		const closed = ids(
			history,
			(event) =>
				event.activityTaskCompletedEventAttributes ?? event.activityTaskFailedEventAttributes,
		);
		const handled = (tasksCompleted.at(-1) ?? 0) > (signals.at(-1) ?? 0);
		const pending =
			tasksScheduled.length > tasksCompleted.length || activities.length > closed.length;
		if (handled && !pending) return true;
		await new Promise((resolve) => setTimeout(resolve, POLL_MS));
	}
	return false;
}

describe("the application workflow", () => {
	it("screens the CV and the LinkedIn once the candidate applies, and saves both reports", async () => {
		const { activities, calls, saved, allSaved } = stub();

		await run(activities, { kind: "applied" }, async (handle) => {
			await allSaved;
			expect(await idle(handle)).toBe(true);
		});

		expect(saved).toHaveLength(SOURCES);
		expect(saved).toContainEqual(
			expect.objectContaining({ source: "linkedin", version: 2, report: expect.anything() }),
		);
		expect(report(saved, "linkedin")).toMatchObject({ silence: null, answers });
		expect(report(saved, "cv")).toEqual({
			silence: null,
			answers: cvAnswers,
			read: "the CV Clef read",
		});
		// The application and the CV are read first. The CV is then judged side by side with
		// LinkedIn, and posts and comments are read side by side, so each in either order.
		expect(calls.slice(0, 2)).toEqual(["loadApplication", "readCv"]);
		const linkedin = calls.slice(2).filter((name) => !CV_ACTIVITIES.has(name));
		expect(linkedin.at(0)).toBe("scrapeLinkedinProfile");
		expect(linkedin.slice(1, 3).sort()).toEqual(["scrapeLinkedinComments", "scrapeLinkedinPosts"]);
		expect(linkedin.slice(3)).toEqual(["judgeLinkedin", "saveScreening", "saveScreening"]);
		expect(calls.indexOf("judgeCv")).toBeLessThan(calls.indexOf("saveScreening"));
	});

	it("gives Clef the CV to compare the LinkedIn with", async () => {
		const compared: unknown[] = [];
		const { activities, allSaved } = stub({
			judgeLinkedin: async (input) => {
				compared.push(input.cv);
				return { answers, read: "the text Clef read" };
			},
		});

		await run(activities, { kind: "applied" }, () => allSaved);

		expect(compared).toEqual([cv]);
	});

	it("reports a CV that cannot be read, asking Clef nothing of it, and goes on", async () => {
		const compared: unknown[] = [];
		const { activities, calls, saved, allSaved } = stub({
			readCv: async () => null,
			judgeLinkedin: async (input) => {
				compared.push(input.cv);
				return { answers: {}, read: "the text Clef read" };
			},
		});

		await run(activities, { kind: "applied" }, () => allSaved);

		expect(report(saved, "cv")).toEqual({ silence: "unreadable", answers: {}, read: "" });
		expect(calls).not.toContain("judgeCv");
		expect(compared).toEqual([null]);
	});

	it("reports a CV with no text, such as a scan, asking Clef nothing of it", async () => {
		const { activities, calls, saved, allSaved } = stub({ readCv: async () => document("") });

		await run(activities, { kind: "applied" }, () => allSaved);

		expect(report(saved, "cv")).toEqual({ silence: "empty", answers: {}, read: "" });
		expect(calls).not.toContain("judgeCv");
	});

	it("screens once however many times applied arrives", async () => {
		const { activities, saved, allSaved } = stub();

		await run(activities, { kind: "applied" }, async (handle) => {
			await handle.signal(APPLICATION_SIGNAL, { kind: "applied" });
			await allSaved;
			expect(await idle(handle)).toBe(true);
			await handle.signal(APPLICATION_SIGNAL, { kind: "applied" });
			expect(await idle(handle)).toBe(true);
		});

		expect(saved).toHaveLength(SOURCES);
	});

	it("reports a candidate with no LinkedIn, scraping nothing", async () => {
		const { activities, calls, saved, allSaved } = stub({
			loadApplication: async (applicationId) => applicant(applicationId, null),
		});

		await run(activities, { kind: "applied" }, () => allSaved);

		expect(report(saved, "linkedin")).toEqual({
			silence: "no-linkedin",
			flags: [],
			recommendations: [],
			answers: {},
			read: "",
		});
		expect(calls).toEqual([
			"loadApplication",
			"readCv",
			"judgeCv",
			"saveScreening",
			"saveScreening",
		]);
	});

	it("reports a profile that cannot be read, asking Clef nothing of it", async () => {
		const { activities, calls, saved, allSaved } = stub({
			scrapeLinkedinProfile: async () => null,
		});

		await run(activities, { kind: "applied" }, () => allSaved);

		expect(report(saved, "linkedin")).toMatchObject({ silence: "unreadable" });
		expect(calls).not.toContain("judgeLinkedin");
	});

	it("ignores an event it does not know, and waits for the application", async () => {
		const { activities, calls, saved, allSaved } = stub();

		await run(activities, { kind: "hired" }, async (handle) => {
			expect(await idle(handle)).toBe(true);
			expect(calls).toEqual([]);
			await handle.signal(APPLICATION_SIGNAL, { kind: "applied" });
			await allSaved;
		});

		expect(saved).toHaveLength(SOURCES);
	});
});
