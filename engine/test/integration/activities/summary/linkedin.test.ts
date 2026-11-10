/**
 * The LinkedIn summary's activities against D1 in memory and a local bucket, with Anthropic's API stood
 * in for at `fetch`: reading what Haiku writes the summary from, keeping it, asking Haiku, and
 * collecting a batched answer.
 */
import { MockActivityEnvironment } from "@temporalio/testing";
import { localBucket } from "@test/bucket";
import { application, memoryDb } from "@test/db";
import { linkedinReport } from "@test/interview";
import { HAIKU_TOKENS, linkedinSummary, serveHaiku, sourcesMessage } from "@test/summary";
import { type ApplicationId, type ClefQuestions, storage } from "@xhire/common";
import { models } from "@xhire/db/node";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
	askForLinkedinSummary,
	collectLinkedinSummary,
	readLinkedinSummarySources,
	storeLinkedinSummaryPrompt,
} from "@/activities/summary/linkedin";
import { outputFormat } from "@/clients/anthropic";
import { LinkedinSummarySchema } from "@/summary/linkedin";

/** The local bucket the engine reads and writes, set before the first read. */
const { put, text, stubEnv } = await localBucket("xhire");

/** Where analysing the LinkedIn kept what it sent Clef. */
const LINKEDIN_FILES = storage.applications.analysis.prompts.linkedin;

/** The LinkedIn summary's files, as the workflow names them. */
const LINKEDIN_SUMMARY_FILES = storage.applications.analysis.prompts.summary.linkedin;

/** The prompt Clef read about the LinkedIn. */
const CLEF_PROMPT = "# Job\n\nSenior Backend Engineer\n\n# Candidate's LinkedIn\n\nSara";

/** The questions Clef was asked over it: the timeline, and the first recommendation's writer. */
const CLEF_QUESTIONS: ClefQuestions = {
	"timeline-match": {
		type: "choice",
		instructions: "Do the employers and dates on the candidate's LinkedIn agree with their CV?",
		criteria: { consistent: "They agree.", conflicting: "They conflict." },
	},
	"relationship-1": {
		type: "choice",
		instructions: "Recommendation 1: who was its writer to the candidate?",
		criteria: { "managed-directly": "Their manager.", teammate: "A teammate." },
	},
};

/** What the bucket keeps under the key, which must be there. */
function kept(key: string): string {
	const found = text(key);
	if (found === null) throw new Error(`Nothing is kept under ${key}`);
	return found;
}

/** Saves what reading the LinkedIn found, its prompt and questions kept where Clef read them. */
async function analyzeLinkedin(applicationId: ApplicationId): Promise<void> {
	const prompt = LINKEDIN_FILES.prompt(applicationId);
	put(prompt, new TextEncoder().encode(CLEF_PROMPT));
	put(
		LINKEDIN_FILES.questions(applicationId),
		new TextEncoder().encode(JSON.stringify(CLEF_QUESTIONS)),
	);
	await models.analyses.save({
		applicationId,
		source: "linkedin",
		version: 1,
		createdAt: 1,
		report: { ...linkedinReport, prompt },
	});
}

/** askForLinkedinSummary run as Temporal runs an activity, where it heartbeats as Haiku streams. */
function askInActivity(args: Parameters<typeof askForLinkedinSummary>[0]) {
	return new MockActivityEnvironment().run(askForLinkedinSummary, args);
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

describe("readLinkedinSummarySources", () => {
	it("gives the prompt Clef read, its questions and answers, each recommendation's, and the flags", async () => {
		const applicationId = await application({ linkedin: "sara-ahmed" });
		await analyzeLinkedin(applicationId);

		expect(await readLinkedinSummarySources(applicationId)).toEqual({
			clefPrompt: CLEF_PROMPT,
			clefQuestions: CLEF_QUESTIONS,
			clefAnswers: linkedinReport.answers,
			recommendationAnswers: [
				{
					relationship: { "managed-directly": 0.8, teammate: 0.2 },
					quality: { relevant: 0.7, generic: 0.3 },
				},
				{ relationship: { teammate: 0.9, other: 0.1 }, quality: null },
			],
			flags: linkedinReport.flags,
		});
	});

	it("gives nothing for a LinkedIn not analyzed, or one Clef read nothing of", async () => {
		const applicationId = await application({ linkedin: "sara-ahmed" });

		expect(await readLinkedinSummarySources(applicationId)).toBeNull();

		await models.analyses.save({
			applicationId,
			source: "linkedin",
			version: 1,
			createdAt: 1,
			report: { skipped: "no-linkedin", flags: [], recommendations: [], answers: {}, prompt: null },
		});
		expect(await readLinkedinSummarySources(applicationId)).toBeNull();
	});
});

describe("storeLinkedinSummaryPrompt", () => {
	it("keeps the message, and the schema Haiku answers in beside it", async () => {
		const applicationId = await application({ linkedin: "sara-ahmed" });

		await storeLinkedinSummaryPrompt({
			promptKey: LINKEDIN_SUMMARY_FILES.prompt(applicationId),
			schemaKey: LINKEDIN_SUMMARY_FILES.schema(applicationId),
			message: "# What the analysis read",
		});

		expect(text(LINKEDIN_SUMMARY_FILES.prompt(applicationId))).toBe("# What the analysis read");
		expect(JSON.parse(kept(LINKEDIN_SUMMARY_FILES.schema(applicationId)))).toEqual(
			outputFormat(LinkedinSummarySchema).schema,
		);
	});
});

describe("askForLinkedinSummary", () => {
	it("asks Haiku with the LinkedIn's cached instructions, and reads and checks its answer", async () => {
		const applicationId = await application({ linkedin: "sara-ahmed" });
		const posted = serveHaiku(linkedinSummary());

		const asked = await askInActivity({
			applicationId,
			message: "# What the analysis read",
			feedback: null,
			requestKey: LINKEDIN_SUMMARY_FILES.attempt(applicationId, 1),
		});

		expect(asked).toEqual({
			kind: "answered",
			checked: { answer: linkedinSummary(), failed: [], tokens: HAIKU_TOKENS },
		});
		const [request] = posted;
		expect(JSON.parse(kept(LINKEDIN_SUMMARY_FILES.attempt(applicationId, 1)))).toMatchObject({
			...request,
		});
		expect(request?.system.at(0)?.text).toContain("# The LinkedIn");
		expect(request?.output_config.format).toEqual(outputFormat(LinkedinSummarySchema));
		expect(request?.messages).toEqual([sourcesMessage("# What the analysis read")]);
	});

	it("names the rules a summary breaks", async () => {
		const applicationId = await application({ linkedin: "sara-ahmed" });
		serveHaiku(
			linkedinSummary({ fair: { rationale: "It describes her look.", isSatisfied: false } }),
		);

		const asked = await askInActivity({
			applicationId,
			message: "# What the analysis read",
			feedback: null,
			requestKey: LINKEDIN_SUMMARY_FILES.attempt(applicationId, 1),
		});

		expect(asked).toMatchObject({
			kind: "answered",
			checked: { failed: [{ key: "fair", rationale: "It describes her look." }] },
		});
	});
});

describe("collectLinkedinSummary", () => {
	it("reads and checks the answer of a batch that has ended", async () => {
		serveHaiku(linkedinSummary());

		expect(await collectLinkedinSummary("msgbatch_1")).toEqual({
			answer: linkedinSummary(),
			failed: [],
			tokens: HAIKU_TOKENS,
		});
	});
});
