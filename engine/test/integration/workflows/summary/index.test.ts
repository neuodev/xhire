/**
 * The summary workflow on Temporal's time-skipping test server, started as the application workflow
 * starts it (workflows/application/summary.ts): one run per application and subject, under its id on
 * main's deployment. Every activity stands in, each call kept for the test to read, so Haiku is never
 * asked; what each activity does is tested beside it (test/integration/activities/summary).
 */
import { fileURLToPath } from "node:url";
import { ApplicationFailure } from "@temporalio/activity";
import { TestWorkflowEnvironment } from "@temporalio/testing";
import {
	bundleWorkflowCode,
	DefaultLogger,
	type LogEntry,
	Runtime,
	Worker,
} from "@temporalio/worker";
import { BATCH_ID } from "@test/ids";
import { brief } from "@test/linkedin";
import { reportWorkflowCoverage, startWorkflowCoverage } from "@test/nyc";
import {
	type ApplicationId,
	type ClaudeRequestKeys,
	JobIdSchema,
	newApplicationId,
	OrgIdSchema,
	storage,
} from "@xhire/common";
import type { ModelUsage } from "@xhire/db/node";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type * as real from "@/activities";
import type { Applicant } from "@/activities/application";
import { bundlerOptions } from "@/bundler";
import type { CheckedAnswer } from "@/shared/attempts";
import {
	type AssessmentSummarySources,
	renderAssessmentSummaryMessage,
} from "@/summary/assessment";
import { type CvSummarySources, renderCvSummaryMessage } from "@/summary/cv";
import { type GithubSummarySources, renderGithubSummaryMessage } from "@/summary/github";
import { type LinkedinSummarySources, renderLinkedinSummaryMessage } from "@/summary/linkedin";
import { renderScreeningSummaryMessage, type ScreeningSummarySources } from "@/summary/screening";
import type { SummaryAnswer } from "@/summary/shared";
import { renderTechnicalSummaryMessage, type TechnicalSummarySources } from "@/summary/technical";
import { summaryWorkflowId } from "@/workflows/application/summary";
import { SUMMARY_WORKFLOW, type SummarySubject } from "@/workflows/summary";

/** The workflows, bundled for the test's worker as the engine bundles them. */
const WORKFLOWS = fileURLToPath(new URL("../../../../src/workflows/index.ts", import.meta.url));

/** The task queue the test's worker polls. */
const TASK_QUEUE = "summary-test";

/** Every activity the engine has, by name: what the stand-ins are picked from. */
type Activities = typeof real;

/** The time-skipping test server, started once for the file. */
let env: TestWorkflowEnvironment;

/** The workflows' bundled code, instrumented, built once for the file. */
let bundle: string;

/** What the workflows' code ran, across every test here: the run fails unless it is all of it. */
const coverage = startWorkflowCoverage();

/** What the workflow logged as a warning or worse, for a test to read. */
const logged: LogEntry[] = [];

beforeAll(async () => {
	// Installed before anything else reaches Temporal's runtime, which is set only once.
	Runtime.install({
		logger: new DefaultLogger("WARN", (entry) => {
			logged.push(entry);
		}),
	});
	env = await TestWorkflowEnvironment.createTimeSkipping();
	({ code: bundle } = await bundleWorkflowCode(
		coverage.augmentBundleOptions({ workflowsPath: WORKFLOWS, ...bundlerOptions }),
	));
});

afterAll(async () => {
	await env.teardown();
	expect(await reportWorkflowCoverage({ coverage, folder: "src/workflows/summary" })).toEqual({});
});

/** The application the stand-ins read: a senior backend job, by Galal. */
function applicant(applicationId: ApplicationId): Applicant {
	return {
		applicationId,
		orgId: OrgIdSchema.parse("3b9f6c2e-1a4d-4e8b-9c7f-2d5e8a1b4c6f"),
		jobId: JobIdSchema.parse("7c9e6679-7425-40de-944b-e07fc1f90ae7"),
		brief,
		linkedinUsername: "galal-ahmed",
		githubUsername: "galal",
		experienceYears: 5,
		cvKey: "cvs/user_2Z/cv.pdf",
	};
}

/** What Haiku's summary took, as the summary's activities report it. */
const SUMMARY_TOKENS = {
	inputTokens: 9_000,
	outputTokens: 1_200,
	cacheWriteTokens: 0,
	cacheReadTokens: 0,
};

/** Haiku's summary, keeping every rule. */
const SUMMARY_KEPT: CheckedAnswer<SummaryAnswer> = {
	answer: {
		summary: { en: "Backend engineer at two fintechs.", ar: "the same, in Arabic" },
		checks: {},
	},
	failed: [],
	tokens: SUMMARY_TOKENS,
};

/** Haiku's summary, breaking the rule that it agrees with what Clef answered. */
const SUMMARY_BROKEN: CheckedAnswer<SummaryAnswer> = {
	...SUMMARY_KEPT,
	failed: [{ key: "agrees", rationale: "It calls them mid." }],
};

/** What the CV's reader gives: what Clef answered about it. */
const CV_SOURCES: CvSummarySources = { clefAnswers: { seniority: { senior: 0.8, mid: 0.2 } } };

/** What the LinkedIn's reader gives. */
const LINKEDIN_SOURCES: LinkedinSummarySources = {
	clefQuestions: {},
	clefAnswers: {},
	recommendationAnswers: [],
	flags: [],
};

/** What the GitHub's reader gives. */
const GITHUB_SOURCES: GithubSummarySources = {
	activity: null,
	openSource: { level: "none", mergedCount: 0, pullRequestCount: 0, issueCount: 0 },
	pullRequestQuestions: null,
	pullRequestAnswers: {},
	repositories: [],
};

/** What the assessment's reader gives. */
const ASSESSMENT_SOURCES: AssessmentSummarySources = {
	clefQuestions: {},
	clefAnswers: {},
	counts: {
		files: { read: 2, unread: 0 },
		commits: { total: 2, conventional: { level: "too-few", commits: 2, conventional: 2 } },
		pullRequests: { total: 1, merged: 1 },
		issues: { total: 1, closed: 0 },
	},
};

/** What the screening interview's reader gives. */
const SCREENING_SOURCES: ScreeningSummarySources = {
	clefQuestions: {},
	clefAnswers: {},
	measures: {
		reason: "covered",
		must: { done: 1, total: 2 },
		talkedMs: 540_000,
		transcripts: { read: 1, lost: 0 },
	},
};

/** What the technical interview's reader gives: the assessment review judged, the DSA question not reached. */
const TECHNICAL_SOURCES: TechnicalSummarySources = {
	clefQuestions: { assessmentReview: {}, dsaQuestion: null },
	clefAnswers: {},
	measures: {
		reason: "candidate-left",
		must: { done: 2, total: 3 },
		talkedMs: 1_500_000,
		transcripts: { read: 1, lost: 0 },
		handover: false,
		approaches: [],
	},
};

/** A subject's summary as the workflow writes it, and the stand-in that gives what it reads. */
type Subject = {
	/** What it is of. */
	subject: SummarySubject;
	/** Its reader, giving what Clef read of it. */
	read: Partial<Activities>;
	/** Its reader's name. */
	reader: keyof Activities;
	/** Its ask's name, and its collect's. */
	activities: { ask: keyof Activities; collect: keyof Activities };
	/** The message Haiku is sent, of what the reader gives. */
	message: string;
	/** Where its request is kept. */
	keys: ClaudeRequestKeys;
	/** What its usage is recorded under. */
	usage: Pick<ModelUsage, "phase" | "task">;
};

/** The CV's summary: the subject the tests of how a summary is drafted write. */
const CV_SUBJECT: Subject = {
	subject: "cv",
	read: { readCvSummarySources: async () => CV_SOURCES },
	reader: "readCvSummarySources",
	activities: { ask: "askForCvSummary", collect: "collectCvSummary" },
	message: renderCvSummaryMessage(brief, CV_SOURCES),
	keys: storage.applications.analysis.prompts.summary.cv,
	usage: { phase: "analysis", task: "cv-summary" },
};

/** Every subject, as the workflow writes it. */
const SUBJECTS: Subject[] = [
	CV_SUBJECT,
	{
		subject: "linkedin",
		read: { readLinkedinSummarySources: async () => LINKEDIN_SOURCES },
		reader: "readLinkedinSummarySources",
		activities: { ask: "askForLinkedinSummary", collect: "collectLinkedinSummary" },
		message: renderLinkedinSummaryMessage(brief, LINKEDIN_SOURCES),
		keys: storage.applications.analysis.prompts.summary.linkedin,
		usage: { phase: "analysis", task: "linkedin-summary" },
	},
	{
		subject: "github",
		read: { readGithubSummarySources: async () => GITHUB_SOURCES },
		reader: "readGithubSummarySources",
		activities: { ask: "askForGithubSummary", collect: "collectGithubSummary" },
		message: renderGithubSummaryMessage(brief, GITHUB_SOURCES),
		keys: storage.applications.analysis.prompts.summary.github,
		usage: { phase: "analysis", task: "github-summary" },
	},
	{
		subject: "assessment",
		read: { readAssessmentSummarySources: async () => ASSESSMENT_SOURCES },
		reader: "readAssessmentSummarySources",
		activities: { ask: "askForAssessmentSummary", collect: "collectAssessmentSummary" },
		message: renderAssessmentSummaryMessage(brief, ASSESSMENT_SOURCES),
		keys: storage.applications.assessment.prompts.summary,
		usage: { phase: "assessment", task: "assessment-summary" },
	},
	{
		subject: "screening",
		read: { readScreeningSummarySources: async () => SCREENING_SOURCES },
		reader: "readScreeningSummarySources",
		activities: { ask: "askForScreeningSummary", collect: "collectScreeningSummary" },
		message: renderScreeningSummaryMessage(brief, SCREENING_SOURCES),
		keys: storage.applications.interviews.screening.prompts.summary,
		usage: { phase: "interview", task: "screening-summary" },
	},
	{
		subject: "technical",
		read: { readTechnicalSummarySources: async () => TECHNICAL_SOURCES },
		reader: "readTechnicalSummarySources",
		activities: { ask: "askForTechnicalSummary", collect: "collectTechnicalSummary" },
		message: renderTechnicalSummaryMessage(brief, TECHNICAL_SOURCES),
		keys: storage.applications.interviews.technical.prompts.summary,
		usage: { phase: "interview", task: "technical-summary" },
	},
];

/**
 * Every activity the workflow calls stood in for, with `overrides` for the test: each reader finds
 * nothing to summarise, and each ask answers at once with a summary that keeps every rule. The calls
 * each got, the prompts stored, the requests asked, the usage recorded and the summaries saved are kept.
 */
function stub(overrides: Partial<Activities> = {}) {
	const calls: string[] = [];
	const prompts: Parameters<Activities["storeSummaryPrompt"]>[0][] = [];
	const asked: Parameters<Activities["askForCvSummary"]>[0][] = [];
	const usage: ModelUsage[] = [];
	const saved: Parameters<Activities["saveSummary"]>[0][] = [];
	const ask: Activities["askForCvSummary"] = async (asking) => {
		asked.push(asking);
		return { kind: "answered", checked: SUMMARY_KEPT };
	};
	const collect = async () => SUMMARY_KEPT;
	const activities: Partial<Activities> = {
		loadApplication: async (applicationId) => applicant(applicationId),
		storeSummaryPrompt: async (stored) => {
			prompts.push(stored);
		},
		recordUsage: async (rows) => {
			usage.push(...rows);
		},
		saveSummary: async (summary) => {
			saved.push(summary);
		},
		readCvSummarySources: async () => null,
		readLinkedinSummarySources: async () => null,
		readGithubSummarySources: async () => null,
		readAssessmentSummarySources: async () => null,
		readScreeningSummarySources: async () => null,
		readTechnicalSummarySources: async () => null,
		askForCvSummary: ask,
		askForLinkedinSummary: ask,
		askForGithubSummary: ask,
		askForAssessmentSummary: ask,
		askForScreeningSummary: ask,
		askForTechnicalSummary: ask,
		collectCvSummary: collect,
		collectLinkedinSummary: collect,
		collectGithubSummary: collect,
		collectAssessmentSummary: collect,
		collectScreeningSummary: collect,
		collectTechnicalSummary: collect,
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
	return { activities: recorded, calls, prompts, asked, usage, saved };
}

/**
 * Runs one summary to its end on a worker with these activities, as the application workflow starts it,
 * and gives what the run ended with.
 */
async function summarize({
	activities,
	applicationId,
	subject,
}: {
	/** The activities the worker runs. */
	activities: object;
	/** The application summarised. */
	applicationId: ApplicationId;
	/** What of it. */
	subject: SummarySubject;
}): Promise<string> {
	const worker = await Worker.create(
		coverage.augmentWorkerOptionsWithBundle({
			connection: env.nativeConnection,
			taskQueue: TASK_QUEUE,
			workflowBundle: { code: bundle },
			activities,
		}),
	);
	return await worker.runUntil(async () => {
		const handle = await env.client.workflow.start(SUMMARY_WORKFLOW, {
			taskQueue: TASK_QUEUE,
			workflowId: summaryWorkflowId({ deployment: "main", applicationId, subject }),
			args: [{ applicationId, subject }],
		});
		await handle.result();
		const { status } = await handle.describe();
		return status.name;
	});
}

describe("the summary workflow", () => {
	it.each(SUBJECTS)(
		"writes the $subject's summary from what Clef read, under its own keys and task",
		async ({ subject, read, reader, activities: names, message, keys, usage: recordedAs }) => {
			const applicationId = newApplicationId();
			const { activities, calls, prompts, asked, usage, saved } = stub(read);

			const status = await summarize({ activities, applicationId, subject });

			expect(status).toBe("COMPLETED");
			expect(calls).toEqual([
				reader,
				"loadApplication",
				"storeSummaryPrompt",
				names.ask,
				"recordUsage",
				"saveSummary",
			]);
			expect(prompts).toEqual([{ promptKey: keys.prompt(applicationId), message }]);
			expect(asked).toEqual([
				{
					applicationId,
					message,
					feedback: null,
					requestKey: keys.attempt(applicationId, 1),
					schemaKey: keys.schema(applicationId),
				},
			]);
			expect(usage).toEqual([
				expect.objectContaining({
					...recordedAs,
					model: "claude-haiku-5-5",
					mode: "direct",
					prompt: keys.prompt(applicationId),
					inputTokens: SUMMARY_TOKENS.inputTokens,
				}),
			]);
			expect(saved).toEqual([
				{
					applicationId,
					subject,
					answer: SUMMARY_KEPT.answer,
					answerKey: keys.answer(applicationId),
					createdAt: expect.any(Number),
				},
			]);
			expect(calls).not.toContain(names.collect);
		},
	);

	it.each(SUBJECTS)(
		"writes nothing of the $subject when Clef read nothing of it",
		async ({ subject, reader }) => {
			const { activities, calls, saved } = stub();

			const status = await summarize({ activities, applicationId: newApplicationId(), subject });

			expect(status).toBe("COMPLETED");
			expect(calls).toEqual([reader]);
			expect(saved).toEqual([]);
		},
	);

	it("collects a batched summary once its batch has ended, recorded at the batch's price", async () => {
		const { activities, calls, usage, saved } = stub({
			...CV_SUBJECT.read,
			askForCvSummary: async () => ({ kind: "batched", batchId: BATCH_ID }),
		});

		await summarize({ activities, applicationId: newApplicationId(), subject: "cv" });

		expect(calls).toContain("collectCvSummary");
		expect(usage).toEqual([expect.objectContaining({ task: "cv-summary", mode: "batch" })]);
		expect(saved).toHaveLength(1);
	});

	it("asks again with what the last summary broke, under the second attempt's key", async () => {
		const asked: Parameters<Activities["askForCvSummary"]>[0][] = [];
		const { activities, usage, saved } = stub({
			...CV_SUBJECT.read,
			askForCvSummary: async (asking) => {
				asked.push(asking);
				const checked = asked.length === 1 ? SUMMARY_BROKEN : SUMMARY_KEPT;
				return { kind: "answered", checked };
			},
		});
		const applicationId = newApplicationId();

		await summarize({ activities, applicationId, subject: "cv" });

		expect(asked.map(({ feedback }) => feedback)).toEqual([null, SUMMARY_BROKEN]);
		expect(asked.map(({ requestKey }) => requestKey)).toEqual([
			CV_SUBJECT.keys.attempt(applicationId, 1),
			CV_SUBJECT.keys.attempt(applicationId, 2),
		]);
		expect(usage).toHaveLength(2);
		expect(saved).toHaveLength(1);
	});

	it("saves nothing once both attempts break a rule, each recorded, and ends all the same", async () => {
		const { activities, usage, saved } = stub({
			...CV_SUBJECT.read,
			askForCvSummary: async () => ({ kind: "answered", checked: SUMMARY_BROKEN }),
		});

		const status = await summarize({
			activities,
			applicationId: newApplicationId(),
			subject: "cv",
		});

		expect(status).toBe("COMPLETED");
		expect(usage).toHaveLength(2);
		expect(saved).toEqual([]);
	});

	it("logs a summary that cannot be written, and ends completed, as nothing waits on it", async () => {
		const { activities, saved } = stub({
			readCvSummarySources: async () => {
				throw ApplicationFailure.nonRetryable("D1 is down", "DatabaseDown");
			},
		});
		const applicationId = newApplicationId();

		const status = await summarize({ activities, applicationId, subject: "cv" });

		expect(status).toBe("COMPLETED");
		expect(saved).toEqual([]);
		expect(logged).toContainEqual(
			expect.objectContaining({
				level: "ERROR",
				message: "Could not write a summary",
				meta: expect.objectContaining({ applicationId, subject: "cv" }),
			}),
		);
	});
});
