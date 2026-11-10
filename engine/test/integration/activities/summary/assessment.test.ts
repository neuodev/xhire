/**
 * The assessment summary's activities against D1 in memory and a local bucket, with Anthropic's API
 * stood in for at `fetch`: reading what Haiku writes the summary from, keeping it, asking Haiku, and
 * collecting a batched answer.
 */
import { MockActivityEnvironment } from "@temporalio/testing";
import { localBucket } from "@test/bucket";
import { application, memoryDb } from "@test/db";
import { treeSummary } from "@test/github";
import { assessmentSummary, HAIKU_TOKENS, serveHaiku, sourcesMessage } from "@test/summary";
import { type ApplicationId, type ClefQuestions, storage } from "@xhire/common";
import { models } from "@xhire/db/node";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
	askForAssessmentSummary,
	collectAssessmentSummary,
	readAssessmentSummarySources,
	storeAssessmentSummaryPrompt,
} from "@/activities/summary/assessment";
import { outputFormat } from "@/clients/anthropic";
import { AssessmentSummarySchema } from "@/summary/assessment";

/** The local bucket the engine reads and writes, set before the first read. */
const { put, text, stubEnv } = await localBucket("xhire");

/** Where evaluating the submission kept what it sent Clef. */
const EVALUATION_FILES = storage.applications.assessment.prompts.evaluation;

/** The assessment summary's files, as the workflow names them. */
const ASSESSMENT_SUMMARY_FILES = storage.applications.assessment.prompts.summary;

/** The prompt Clef read about the submission. */
const CLEF_PROMPT = "# Assessment\n\nBuild a rate limiter.\n\n# Files\n\nsrc/limiter.ts";

/** The question Clef was asked over it: the rubric's one check. */
const CLEF_QUESTIONS: ClefQuestions = {
	"rubric-1": {
		type: "choice",
		instructions: 'Does the submission meet rubric check 1, "Returns 429 past the limit"?',
		criteria: { met: "Met.", "not-met": "Not met." },
	},
};

/** What our code counted of the submission. */
const COUNTS = {
	files: { read: 3, unread: 0 },
	commits: { total: 2, conventional: { level: "too-few", commits: 2, conventional: 2 } },
	pullRequests: { total: 0, merged: 0 },
	issues: { total: 0, closed: 0 },
} as const;

/** What the bucket keeps under the key, which must be there. */
function kept(key: string): string {
	const found = text(key);
	if (found === null) throw new Error(`Nothing is kept under ${key}`);
	return found;
}

/** Saves what evaluating the submission found, its prompt and questions kept where Clef read them. */
async function evaluateSubmission(applicationId: ApplicationId): Promise<void> {
	const prompt = EVALUATION_FILES.prompt(applicationId);
	put(prompt, new TextEncoder().encode(CLEF_PROMPT));
	put(
		EVALUATION_FILES.questions(applicationId),
		new TextEncoder().encode(JSON.stringify(CLEF_QUESTIONS)),
	);
	await models.assessments.evaluations.save({
		applicationId,
		version: 1,
		createdAt: 1,
		report: {
			skipped: null,
			rubric: ["Returns 429 past the limit"],
			summary: { tree: treeSummary(), ...COUNTS },
			answers: { "rubric-1": { met: 0.9, "not-met": 0.1 } },
			prompt,
		},
	});
}

/** askForAssessmentSummary run as Temporal runs an activity, where it heartbeats as Haiku streams. */
function askInActivity(args: Parameters<typeof askForAssessmentSummary>[0]) {
	return new MockActivityEnvironment().run(askForAssessmentSummary, args);
}

/** The settings the activities read: the bucket's and Anthropic's. */
beforeAll(() => {
	stubEnv();
	vi.stubEnv("ANTHROPIC_API_KEY", "anthropic-key");
	vi.stubEnv("ANTHROPIC_MODE", "direct");
});

/** A database of its own for each test. */
beforeEach(() => {
	memoryDb();
});

/** Undoes each test's stand-ins for `fetch`. */
afterEach(() => {
	vi.restoreAllMocks();
});

/** Undoes the settings once the file's tests are done. */
afterAll(() => {
	vi.unstubAllEnvs();
});

describe("readAssessmentSummarySources", () => {
	it("gives the prompt Clef read, its questions and answers, and what our code counted", async () => {
		const applicationId = await application({ linkedin: null });
		await evaluateSubmission(applicationId);

		expect(await readAssessmentSummarySources(applicationId)).toEqual({
			clefPrompt: CLEF_PROMPT,
			clefQuestions: CLEF_QUESTIONS,
			clefAnswers: { "rubric-1": { met: 0.9, "not-met": 0.1 } },
			counts: COUNTS,
		});
	});

	it("gives nothing for a submission not evaluated, or one with nothing read", async () => {
		const applicationId = await application({ linkedin: null });

		expect(await readAssessmentSummarySources(applicationId)).toBeNull();

		await models.assessments.evaluations.save({
			applicationId,
			version: 1,
			createdAt: 1,
			report: { skipped: "unreadable", rubric: [], summary: null, answers: {}, prompt: null },
		});
		expect(await readAssessmentSummarySources(applicationId)).toBeNull();
	});

	it("gives nothing when the bucket no longer keeps what Clef read", async () => {
		const applicationId = await application({ linkedin: null });
		await models.assessments.evaluations.save({
			applicationId,
			version: 1,
			createdAt: 1,
			report: {
				skipped: null,
				rubric: [],
				summary: { tree: treeSummary(), ...COUNTS },
				answers: {},
				prompt: EVALUATION_FILES.prompt(applicationId),
			},
		});

		expect(await readAssessmentSummarySources(applicationId)).toBeNull();
	});
});

describe("storeAssessmentSummaryPrompt", () => {
	it("keeps the message, and the schema Haiku answers in beside it", async () => {
		const applicationId = await application({ linkedin: null });

		await storeAssessmentSummaryPrompt({
			promptKey: ASSESSMENT_SUMMARY_FILES.prompt(applicationId),
			schemaKey: ASSESSMENT_SUMMARY_FILES.schema(applicationId),
			message: "# What the analysis read",
		});

		expect(text(ASSESSMENT_SUMMARY_FILES.prompt(applicationId))).toBe("# What the analysis read");
		expect(JSON.parse(kept(ASSESSMENT_SUMMARY_FILES.schema(applicationId)))).toEqual(
			outputFormat(AssessmentSummarySchema).schema,
		);
	});
});

describe("askForAssessmentSummary", () => {
	it("asks Haiku with the assessment's cached instructions, and reads and checks its answer", async () => {
		const applicationId = await application({ linkedin: null });
		const posted = serveHaiku(assessmentSummary());

		const asked = await askInActivity({
			applicationId,
			message: "# What the analysis read",
			feedback: null,
			requestKey: ASSESSMENT_SUMMARY_FILES.attempt(applicationId, 1),
		});

		expect(asked).toEqual({
			kind: "answered",
			checked: { answer: assessmentSummary(), failed: [], tokens: HAIKU_TOKENS },
		});
		const [request] = posted;
		expect(JSON.parse(kept(ASSESSMENT_SUMMARY_FILES.attempt(applicationId, 1)))).toMatchObject({
			...request,
		});
		expect(request?.system.at(0)?.text).toContain("# The assessment");
		expect(request?.output_config.format).toEqual(outputFormat(AssessmentSummarySchema));
		expect(request?.messages).toEqual([sourcesMessage("# What the analysis read")]);
	});

	it("names the rules a summary breaks", async () => {
		const applicationId = await application({ linkedin: null });
		serveHaiku(
			assessmentSummary({ blameless: { rationale: "It says AI wrote it.", isSatisfied: false } }),
		);

		const asked = await askInActivity({
			applicationId,
			message: "# What the analysis read",
			feedback: null,
			requestKey: ASSESSMENT_SUMMARY_FILES.attempt(applicationId, 1),
		});

		expect(asked).toMatchObject({
			kind: "answered",
			checked: { failed: [{ key: "blameless", rationale: "It says AI wrote it." }] },
		});
	});
});

describe("collectAssessmentSummary", () => {
	it("reads and checks the answer of a batch that has ended", async () => {
		serveHaiku(assessmentSummary());

		expect(await collectAssessmentSummary("msgbatch_1")).toEqual({
			answer: assessmentSummary(),
			failed: [],
			tokens: HAIKU_TOKENS,
		});
	});
});
