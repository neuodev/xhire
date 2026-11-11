/**
 * The technical summary's activities against D1 in memory and a local bucket, with Anthropic's API
 * stood in for at `fetch`: reading what Haiku writes the summary from, keeping it, asking Haiku, and
 * collecting a batched answer.
 */
import { MockActivityEnvironment } from "@temporalio/testing";
import { localBucket } from "@test/bucket";
import { application, memoryDb } from "@test/db";
import { HAIKU_TOKENS, serveHaiku, sourcesMessage, technicalSummary } from "@test/summary";
import {
	type ApplicationId,
	type ClefQuestions,
	type InterviewId,
	newInterviewId,
	storage,
} from "@xhire/common";
import { models } from "@xhire/db/node";
import type { TechnicalReport } from "@xhire/db/schemas";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
	askForTechnicalSummary,
	collectTechnicalSummary,
	readTechnicalSummarySources,
	storeTechnicalSummaryPrompt,
} from "@/activities/summary/technical";
import { outputFormat } from "@/clients/anthropic";
import { TechnicalSummarySchema } from "@/summary/technical";

/** The local bucket the engine reads and writes, set before the first read. */
const { put, text, stubEnv } = await localBucket("xhire");

/** Where evaluating the interview kept what it sent Clef, a request per half. */
const EVALUATION_FILES = storage.applications.interviews.technical.prompts.evaluation;

/** The technical summary's files, as the workflow names them. */
const TECHNICAL_SUMMARY_FILES = storage.applications.interviews.technical.prompts.summary;

/** The prompt Clef read about the assessment review: a call dropped, and the candidate joined again. */
const ASSESSMENT_REVIEW_PROMPT =
	"# Transcript\n\n## Call 1\n\nThe limiter refills.\n\n## Call 2\n\nPer key.";

/** The question Clef was asked over it. */
const ASSESSMENT_REVIEW_QUESTIONS: ClefQuestions = {
	understanding: {
		type: "choice",
		instructions: "Does the candidate understand what the lines really do?",
		criteria: { accurate: "Says what they do.", partial: "Misses a case." },
	},
};

/** What our code measured of the interview: the call never moved on to the DSA question. */
const MEASURES = {
	reason: "out-of-time",
	must: { done: 3, total: 3 },
	talkedMs: 2_460_000,
	transcripts: { read: 2, lost: 0 },
	handover: false,
	approaches: [],
} as const;

/** The report evaluating the interview saved, Clef having read the assessment review only (`review`). */
function buildReport(applicationId: ApplicationId): TechnicalReport {
	return {
		skipped: null,
		summary: { ...MEASURES, approaches: [] },
		answers: { understanding: { accurate: 0.75, partial: 0.25 } },
		prompts: { review: EVALUATION_FILES.review.prompt(applicationId), coding: null },
	};
}

/** What the bucket keeps under the key, which must be there. */
function kept(key: string): string {
	const found = text(key);
	if (found === null) throw new Error(`Nothing is kept under ${key}`);
	return found;
}

/** A technical interview the candidate of a new application was invited to: its application and id. */
async function invite(): Promise<{ applicationId: ApplicationId; interviewId: InterviewId }> {
	const applicationId = await application({ linkedin: null });
	const interviewId = newInterviewId();
	await models.interviews.invite({
		id: interviewId,
		applicationId,
		kind: "technical",
		plan: storage.applications.interviews.technical.plan(applicationId),
		invitedAt: 1,
		expiresAt: 2,
		sections: [],
	});
	return { applicationId, interviewId };
}

/** Saves the interview's evaluation, and keeps what Clef read of the assessment review where it read it. */
async function evaluateInterview(applicationId: ApplicationId, interviewId: InterviewId) {
	put(
		EVALUATION_FILES.review.prompt(applicationId),
		new TextEncoder().encode(ASSESSMENT_REVIEW_PROMPT),
	);
	put(
		EVALUATION_FILES.review.questions(applicationId),
		new TextEncoder().encode(JSON.stringify(ASSESSMENT_REVIEW_QUESTIONS)),
	);
	await models.interviews.saveEvaluation({
		interviewId,
		version: 1,
		report: buildReport(applicationId),
		createdAt: 1,
	});
}

/** askForTechnicalSummary run as Temporal runs an activity, where it heartbeats as Haiku streams. */
function askInActivity(args: Parameters<typeof askForTechnicalSummary>[0]) {
	return new MockActivityEnvironment().run(askForTechnicalSummary, args);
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

describe("readTechnicalSummarySources", () => {
	it("gives what Clef read of each half it judged, its questions and answers, and the measures", async () => {
		const { applicationId, interviewId } = await invite();
		await evaluateInterview(applicationId, interviewId);

		expect(await readTechnicalSummarySources(applicationId)).toEqual({
			assessmentReview: {
				clefPrompt: ASSESSMENT_REVIEW_PROMPT,
				clefQuestions: ASSESSMENT_REVIEW_QUESTIONS,
			},
			dsaQuestion: { clefPrompt: null, clefQuestions: null },
			clefAnswers: { understanding: { accurate: 0.75, partial: 0.25 } },
			measures: MEASURES,
		});
	});

	it("gives nothing for an interview not evaluated, or one Clef was not asked about", async () => {
		const { applicationId, interviewId } = await invite();

		expect(await readTechnicalSummarySources(applicationId)).toBeNull();

		await models.interviews.saveEvaluation({
			interviewId,
			version: 1,
			report: {
				skipped: "no-half-judged",
				summary: { ...MEASURES, approaches: [] },
				answers: {},
				prompts: { review: null, coding: null },
			},
			createdAt: 1,
		});
		expect(await readTechnicalSummarySources(applicationId)).toBeNull();
	});

	it("gives nothing when the bucket no longer keeps what Clef read", async () => {
		const { applicationId, interviewId } = await invite();
		await models.interviews.saveEvaluation({
			interviewId,
			version: 1,
			report: buildReport(applicationId),
			createdAt: 1,
		});

		expect(await readTechnicalSummarySources(applicationId)).toBeNull();
	});
});

describe("storeTechnicalSummaryPrompt", () => {
	it("keeps the message, and the schema Haiku answers in beside it", async () => {
		const { applicationId } = await invite();

		await storeTechnicalSummaryPrompt({
			promptKey: TECHNICAL_SUMMARY_FILES.prompt(applicationId),
			schemaKey: TECHNICAL_SUMMARY_FILES.schema(applicationId),
			message: "# What the analysis read of the assessment review",
		});

		expect(text(TECHNICAL_SUMMARY_FILES.prompt(applicationId))).toBe(
			"# What the analysis read of the assessment review",
		);
		expect(JSON.parse(kept(TECHNICAL_SUMMARY_FILES.schema(applicationId)))).toEqual(
			outputFormat(TechnicalSummarySchema).schema,
		);
	});
});

describe("askForTechnicalSummary", () => {
	it("asks Haiku with the interview's cached instructions, and reads and checks its answer", async () => {
		const { applicationId } = await invite();
		const posted = serveHaiku(technicalSummary());

		const asked = await askInActivity({
			applicationId,
			message: "# What the analysis read of the assessment review",
			feedback: null,
			requestKey: TECHNICAL_SUMMARY_FILES.attempt(applicationId, 1),
		});

		expect(asked).toEqual({
			kind: "answered",
			checked: { answer: technicalSummary(), failed: [], tokens: HAIKU_TOKENS },
		});
		const [request] = posted;
		expect(JSON.parse(kept(TECHNICAL_SUMMARY_FILES.attempt(applicationId, 1)))).toMatchObject({
			...request,
		});
		expect(request?.system.at(0)?.text).toContain("# The technical interview");
		expect(request?.output_config.format).toEqual(outputFormat(TechnicalSummarySchema));
		expect(request?.messages).toEqual([
			sourcesMessage("# What the analysis read of the assessment review"),
		]);
	});

	it("names the rules a summary breaks", async () => {
		const { applicationId } = await invite();
		serveHaiku(
			technicalSummary({
				unguessed: { rationale: "It guesses at the DSA question.", isSatisfied: false },
			}),
		);

		const asked = await askInActivity({
			applicationId,
			message: "# What the analysis read of the assessment review",
			feedback: null,
			requestKey: TECHNICAL_SUMMARY_FILES.attempt(applicationId, 1),
		});

		expect(asked).toMatchObject({
			kind: "answered",
			checked: { failed: [{ key: "unguessed", rationale: "It guesses at the DSA question." }] },
		});
	});
});

describe("collectTechnicalSummary", () => {
	it("reads and checks the answer of a batch that has ended", async () => {
		serveHaiku(technicalSummary());

		expect(await collectTechnicalSummary("msgbatch_1")).toEqual({
			answer: technicalSummary(),
			failed: [],
			tokens: HAIKU_TOKENS,
		});
	});
});
