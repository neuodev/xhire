/**
 * The screening summary's activities against D1 in memory and a local bucket, with Anthropic's API
 * stood in for at `fetch`: reading what Haiku writes the summary from, keeping it, asking Haiku, and
 * collecting a batched answer.
 */
import { MockActivityEnvironment } from "@temporalio/testing";
import { localBucket } from "@test/bucket";
import { application, memoryDb } from "@test/db";
import { HAIKU_TOKENS, screeningSummary, serveHaiku, sourcesMessage } from "@test/summary";
import {
	type ApplicationId,
	type ClefQuestions,
	type InterviewId,
	newInterviewId,
	storage,
} from "@xhire/common";
import { models } from "@xhire/db/node";
import type { ScreeningReport } from "@xhire/db/schemas";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
	askForScreeningSummary,
	collectScreeningSummary,
	readScreeningSummarySources,
	storeScreeningSummaryPrompt,
} from "@/activities/summary/screening";
import { outputFormat } from "@/clients/anthropic";
import { ScreeningSummarySchema } from "@/summary/screening";

/** The local bucket the engine reads and writes, set before the first read. */
const { put, text, stubEnv } = await localBucket("xhire");

/** Where evaluating the interview kept what it sent Clef. */
const EVALUATION_FILES = storage.applications.interviews.screening.prompts.evaluation;

/** The screening summary's files, as the workflow names them. */
const SCREENING_SUMMARY_FILES = storage.applications.interviews.screening.prompts.summary;

/** The prompt Clef read about the interview: a call dropped, and the candidate joined again. */
const CLEF_PROMPT = "# Transcript\n\n## Call 1\n\nI led the rewrite.\n\n## Call 2\n\nIn Go.";

/** The question Clef was asked over it. */
const CLEF_QUESTIONS: ClefQuestions = {
	experience: {
		type: "choice",
		instructions: "How real is the experience they describe?",
		criteria: { concrete: "Names systems and numbers.", vague: "Speaks in general." },
	},
};

/** What our code measured of the interview. */
const MEASURES = {
	reason: "covered",
	must: { done: 2, total: 2 },
	talkedMs: 540_000,
	transcripts: { read: 2, lost: 0 },
} as const;

/** The report evaluating the interview saved, Clef having read what is kept under `prompt`. */
function buildReport(applicationId: ApplicationId): ScreeningReport {
	return {
		skipped: null,
		summary: MEASURES,
		answers: { experience: { concrete: 0.8, vague: 0.2 } },
		prompt: EVALUATION_FILES.prompt(applicationId),
	};
}

/** What the bucket keeps under the key, which must be there. */
function kept(key: string): string {
	const found = text(key);
	if (found === null) throw new Error(`Nothing is kept under ${key}`);
	return found;
}

/** A screening interview the candidate of a new application was invited to: its application and id. */
async function invite(): Promise<{ applicationId: ApplicationId; interviewId: InterviewId }> {
	const applicationId = await application({ linkedin: null });
	const interviewId = newInterviewId();
	await models.interviews.invite({
		id: interviewId,
		applicationId,
		kind: "screening",
		plan: storage.applications.interviews.screening.plan(applicationId),
		invitedAt: 1,
		expiresAt: 2,
		sections: [],
	});
	return { applicationId, interviewId };
}

/** Saves the interview's evaluation, and keeps what Clef read where it read it. */
async function evaluateInterview(applicationId: ApplicationId, interviewId: InterviewId) {
	put(EVALUATION_FILES.prompt(applicationId), new TextEncoder().encode(CLEF_PROMPT));
	put(
		EVALUATION_FILES.questions(applicationId),
		new TextEncoder().encode(JSON.stringify(CLEF_QUESTIONS)),
	);
	await models.interviews.saveEvaluation({
		interviewId,
		version: 1,
		report: buildReport(applicationId),
		createdAt: 1,
	});
}

/** askForScreeningSummary run as Temporal runs an activity, where it heartbeats as Haiku streams. */
function askInActivity(args: Parameters<typeof askForScreeningSummary>[0]) {
	return new MockActivityEnvironment().run(askForScreeningSummary, args);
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

describe("readScreeningSummarySources", () => {
	it("gives the prompt Clef read, every call in order, its questions and answers, and the measures", async () => {
		const { applicationId, interviewId } = await invite();
		await evaluateInterview(applicationId, interviewId);

		expect(await readScreeningSummarySources(applicationId)).toEqual({
			clefPrompt: CLEF_PROMPT,
			clefQuestions: CLEF_QUESTIONS,
			clefAnswers: { experience: { concrete: 0.8, vague: 0.2 } },
			measures: MEASURES,
		});
	});

	it("gives nothing for an interview not evaluated, or one Clef was not asked about", async () => {
		const { applicationId, interviewId } = await invite();

		expect(await readScreeningSummarySources(applicationId)).toBeNull();

		await models.interviews.saveEvaluation({
			interviewId,
			version: 1,
			report: { skipped: "no-transcript", summary: MEASURES, answers: {}, prompt: null },
			createdAt: 1,
		});
		expect(await readScreeningSummarySources(applicationId)).toBeNull();
	});

	it("gives nothing when the bucket no longer keeps what Clef read", async () => {
		const { applicationId, interviewId } = await invite();
		await models.interviews.saveEvaluation({
			interviewId,
			version: 1,
			report: buildReport(applicationId),
			createdAt: 1,
		});

		expect(await readScreeningSummarySources(applicationId)).toBeNull();
	});
});

describe("storeScreeningSummaryPrompt", () => {
	it("keeps the message, and the schema Haiku answers in beside it", async () => {
		const { applicationId } = await invite();

		await storeScreeningSummaryPrompt({
			promptKey: SCREENING_SUMMARY_FILES.prompt(applicationId),
			schemaKey: SCREENING_SUMMARY_FILES.schema(applicationId),
			message: "# What the analysis read",
		});

		expect(text(SCREENING_SUMMARY_FILES.prompt(applicationId))).toBe("# What the analysis read");
		expect(JSON.parse(kept(SCREENING_SUMMARY_FILES.schema(applicationId)))).toEqual(
			outputFormat(ScreeningSummarySchema).schema,
		);
	});
});

describe("askForScreeningSummary", () => {
	it("asks Haiku with the interview's cached instructions, and reads and checks its answer", async () => {
		const { applicationId } = await invite();
		const posted = serveHaiku(screeningSummary());

		const asked = await askInActivity({
			applicationId,
			message: "# What the analysis read",
			feedback: null,
			requestKey: SCREENING_SUMMARY_FILES.attempt(applicationId, 1),
		});

		expect(asked).toEqual({
			kind: "answered",
			checked: { answer: screeningSummary(), failed: [], tokens: HAIKU_TOKENS },
		});
		const [request] = posted;
		expect(JSON.parse(kept(SCREENING_SUMMARY_FILES.attempt(applicationId, 1)))).toMatchObject({
			...request,
		});
		expect(request?.system.at(0)?.text).toContain("# The screening interview");
		expect(request?.output_config.format).toEqual(outputFormat(ScreeningSummarySchema));
		expect(request?.messages).toEqual([sourcesMessage("# What the analysis read")]);
	});

	it("names the rules a summary breaks", async () => {
		const { applicationId } = await invite();
		serveHaiku(
			screeningSummary({
				substantive: { rationale: "It mentions the accent.", isSatisfied: false },
			}),
		);

		const asked = await askInActivity({
			applicationId,
			message: "# What the analysis read",
			feedback: null,
			requestKey: SCREENING_SUMMARY_FILES.attempt(applicationId, 1),
		});

		expect(asked).toMatchObject({
			kind: "answered",
			checked: { failed: [{ key: "substantive", rationale: "It mentions the accent." }] },
		});
	});
});

describe("collectScreeningSummary", () => {
	it("reads and checks the answer of a batch that has ended", async () => {
		serveHaiku(screeningSummary());

		expect(await collectScreeningSummary("msgbatch_1")).toEqual({
			answer: screeningSummary(),
			failed: [],
			tokens: HAIKU_TOKENS,
		});
	});
});
