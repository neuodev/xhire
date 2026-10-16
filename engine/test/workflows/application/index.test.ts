import { fileURLToPath } from "node:url";
import { TestWorkflowEnvironment } from "@temporalio/testing";
import { bundleWorkflowCode, Worker } from "@temporalio/worker";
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

/** What the stub reads of the CV: one page, made with Canva. */
const cv = {
	text: "Sara Ahmed\nSenior Backend Engineer",
	pages: 1,
	bytes: 81_552,
	info: {
		title: null,
		author: null,
		creator: "Canva",
		producer: "Canva",
		createdAt: null,
		modifiedAt: null,
	},
};

/** Clef's answers, all certain, for a profile with experience and nothing else to judge. */
const answers = {
	"experience-relevance": { "same-role": 1 },
	accomplishments: { "measured-outcomes": 1 },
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

/**
 * Every activity stubbed, none reaching a real service, with `overrides` for the test; the
 * calls each got, and the screenings saved, are recorded. `firstSave` settles on the first
 * screening saved, which is when a test may look.
 */
function stub(overrides: Partial<Activities> = {}) {
	const calls: string[] = [];
	const saved: Screening[] = [];
	let settle = () => {};
	const firstSave = new Promise<void>((resolve) => {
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
			settle();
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
	return { activities: recorded, calls, saved, firstSave };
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
	it("screens the LinkedIn once the candidate applies, and saves the score", async () => {
		const { activities, calls, saved, firstSave } = stub();

		await run(activities, { kind: "applied" }, async (handle) => {
			await firstSave;
			expect(await idle(handle)).toBe(true);
		});

		expect(saved).toHaveLength(1);
		expect(saved.at(0)).toMatchObject({
			source: "linkedin",
			version: 1,
			report: { silence: null },
		});
		expect(saved.at(0)?.score).toBeGreaterThan(0);
		// The CV is screened side by side with LinkedIn, and posts and comments are read side by
		// side with each other, so each in either order.
		const cv = calls.filter((name) => CV_ACTIVITIES.has(name));
		const linkedin = calls.filter((name) => !CV_ACTIVITIES.has(name));
		expect(cv).toEqual(["readCv", "judgeCv"]);
		expect(calls.indexOf("readCv")).toBeGreaterThan(calls.indexOf("loadApplication"));
		expect(calls.indexOf("judgeCv")).toBeLessThan(calls.indexOf("saveScreening"));
		expect(linkedin.at(0)).toBe("loadApplication");
		expect(linkedin.at(1)).toBe("scrapeLinkedinProfile");
		expect(linkedin.slice(2, 4).sort()).toEqual(["scrapeLinkedinComments", "scrapeLinkedinPosts"]);
		expect(linkedin.slice(4)).toEqual(["judgeLinkedin", "saveScreening"]);
	});

	it("asks Clef nothing about a CV that cannot be read, and goes on screening", async () => {
		const { activities, calls, saved, firstSave } = stub({ readCv: async () => null });

		await run(activities, { kind: "applied" }, () => firstSave);

		expect(saved.at(0)).toMatchObject({ source: "linkedin" });
		expect(calls).not.toContain("judgeCv");
	});

	it("asks Clef nothing about a CV with no text, such as a scan", async () => {
		const { activities, calls, firstSave } = stub({ readCv: async () => ({ ...cv, text: "" }) });

		await run(activities, { kind: "applied" }, () => firstSave);

		expect(calls).toContain("readCv");
		expect(calls).not.toContain("judgeCv");
	});

	it("screens once however many times applied arrives", async () => {
		const { activities, saved, firstSave } = stub();

		await run(activities, { kind: "applied" }, async (handle) => {
			await handle.signal(APPLICATION_SIGNAL, { kind: "applied" });
			await firstSave;
			expect(await idle(handle)).toBe(true);
			await handle.signal(APPLICATION_SIGNAL, { kind: "applied" });
			expect(await idle(handle)).toBe(true);
		});

		expect(saved).toHaveLength(1);
	});

	it("saves not enough signal, scraping nothing, for a candidate with no LinkedIn", async () => {
		const { activities, calls, saved, firstSave } = stub({
			loadApplication: async (applicationId) => applicant(applicationId, null),
		});

		await run(activities, { kind: "applied" }, () => firstSave);

		expect(saved.at(0)).toMatchObject({ score: null, report: { silence: "no-linkedin" } });
		expect(calls).toEqual(["loadApplication", "readCv", "judgeCv", "saveScreening"]);
	});

	it("saves not enough signal for a profile that cannot be read, asking Clef nothing", async () => {
		const { activities, calls, saved, firstSave } = stub({
			scrapeLinkedinProfile: async () => null,
		});

		await run(activities, { kind: "applied" }, () => firstSave);

		expect(saved.at(0)).toMatchObject({ score: null, report: { silence: "unreadable" } });
		expect(calls).not.toContain("judgeLinkedin");
	});

	it("ignores an event it does not know, and waits for the application", async () => {
		const { activities, calls, saved, firstSave } = stub();

		await run(activities, { kind: "hired" }, async (handle) => {
			expect(await idle(handle)).toBe(true);
			expect(calls).toEqual([]);
			await handle.signal(APPLICATION_SIGNAL, { kind: "applied" });
			await firstSave;
		});

		expect(saved).toHaveLength(1);
	});
});
