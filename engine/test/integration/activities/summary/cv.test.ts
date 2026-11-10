/**
 * The CV summary's activities against D1 in memory and a local bucket, with Anthropic's API stood in
 * for at `fetch`: reading what Haiku writes the summary from, keeping it, asking Haiku, and collecting
 * a batched answer.
 */
import { MockActivityEnvironment } from "@temporalio/testing";
import { localBucket } from "@test/bucket";
import { application, memoryDb } from "@test/db";
import { cvSummary, HAIKU_TOKENS, serveHaiku, sourcesMessage } from "@test/summary";
import { type ApplicationId, storage } from "@xhire/common";
import { models } from "@xhire/db/node";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
	askForCvSummary,
	collectCvSummary,
	readCvSummarySources,
	storeCvSummaryPrompt,
} from "@/activities/summary/cv";
import { outputFormat } from "@/clients/anthropic";
import { CvSummarySchema } from "@/summary/cv";
import { summaryRevision } from "@/summary/shared";

/** The local bucket the engine reads and writes, set before the first read. */
const { put, text, stubEnv } = await localBucket("xhire");

/** The CV summary's files, as the workflow names them. */
const CV_SUMMARY_FILES = storage.applications.analysis.prompts.summary.cv;

/** What the bucket keeps under the key, which must be there. */
function kept(key: string): string {
	const found = text(key);
	if (found === null) throw new Error(`Nothing is kept under ${key}`);
	return found;
}

/** Saves what reading the CV found, its text kept where Clef read it. */
async function analyzeCv(applicationId: ApplicationId): Promise<void> {
	const prompt = storage.applications.analysis.prompts.cv.prompt(applicationId);
	put(
		prompt,
		new TextEncoder().encode("# Job\n\nSenior Backend Engineer\n\n# Candidate's CV\n\nSara"),
	);
	await models.analyses.save({
		applicationId,
		source: "cv",
		version: 1,
		createdAt: 1,
		report: { skipped: null, answers: { seniority: { senior: 0.8, mid: 0.2 } }, prompt },
	});
}

/** askForCvSummary run as Temporal runs an activity, where it heartbeats as Haiku's answer streams. */
function askInActivity(args: Parameters<typeof askForCvSummary>[0]) {
	return new MockActivityEnvironment().run(askForCvSummary, args);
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

describe("readCvSummarySources", () => {
	it("gives the prompt Clef read, and what it answered", async () => {
		const applicationId = await application({ linkedin: null });
		await analyzeCv(applicationId);

		expect(await readCvSummarySources(applicationId)).toEqual({
			clefPrompt: "# Job\n\nSenior Backend Engineer\n\n# Candidate's CV\n\nSara",
			clefAnswers: { seniority: { senior: 0.8, mid: 0.2 } },
		});
	});

	it("gives nothing for a CV not analyzed, or one Clef read nothing of", async () => {
		const applicationId = await application({ linkedin: null });

		expect(await readCvSummarySources(applicationId)).toBeNull();

		await models.analyses.save({
			applicationId,
			source: "cv",
			version: 1,
			createdAt: 1,
			report: { skipped: "empty", answers: {}, prompt: null },
		});
		expect(await readCvSummarySources(applicationId)).toBeNull();
	});
});

describe("storeCvSummaryPrompt", () => {
	it("keeps the message, and the schema Haiku answers in beside it", async () => {
		const applicationId = await application({ linkedin: null });

		await storeCvSummaryPrompt({
			promptKey: CV_SUMMARY_FILES.prompt(applicationId),
			schemaKey: CV_SUMMARY_FILES.schema(applicationId),
			message: "# What the analysis read",
		});

		expect(text(CV_SUMMARY_FILES.prompt(applicationId))).toBe("# What the analysis read");
		expect(JSON.parse(kept(CV_SUMMARY_FILES.schema(applicationId)))).toEqual(
			outputFormat(CvSummarySchema).schema,
		);
	});
});

describe("askForCvSummary", () => {
	it("asks Haiku with the CV's cached instructions, and reads and checks its answer", async () => {
		const applicationId = await application({ linkedin: null });
		const posted = serveHaiku(cvSummary());

		const asked = await askInActivity({
			applicationId,
			message: "# What the analysis read",
			feedback: null,
			requestKey: CV_SUMMARY_FILES.attempt(applicationId, 1),
		});

		expect(asked).toEqual({
			kind: "answered",
			checked: { answer: cvSummary(), failed: [], tokens: HAIKU_TOKENS },
		});
		const [request] = posted;
		expect(JSON.parse(kept(CV_SUMMARY_FILES.attempt(applicationId, 1)))).toMatchObject({
			...request,
		});
		expect(request?.model).toBe("claude-haiku-5-5");
		expect(request?.max_tokens).toBe(8_000);
		expect(request?.system.at(0)?.text).toContain("# The CV");
		expect(request?.system.at(0)?.cache_control).toEqual({ type: "ephemeral" });
		expect(request?.output_config).toEqual({
			effort: "low",
			format: outputFormat(CvSummarySchema),
		});
		expect(request?.messages).toEqual([sourcesMessage("# What the analysis read")]);
	});

	it("names the rules a summary breaks", async () => {
		const applicationId = await application({ linkedin: null });
		serveHaiku(cvSummary({ agrees: { rationale: "It calls them mid.", isSatisfied: false } }));

		const asked = await askInActivity({
			applicationId,
			message: "# What the analysis read",
			feedback: null,
			requestKey: CV_SUMMARY_FILES.attempt(applicationId, 1),
		});

		expect(asked).toMatchObject({
			kind: "answered",
			checked: { failed: [{ key: "agrees", rationale: "It calls them mid." }] },
		});
	});

	it("asked again, shows Haiku its last summary and the rules it broke", async () => {
		const applicationId = await application({ linkedin: null });
		const failed = [{ key: "agrees", rationale: "It calls them mid." }];
		const posted = serveHaiku(cvSummary());

		await askInActivity({
			applicationId,
			message: "# What the analysis read",
			feedback: { answer: cvSummary(), failed },
			requestKey: CV_SUMMARY_FILES.attempt(applicationId, 2),
		});

		expect(posted.at(0)?.messages).toEqual([
			sourcesMessage("# What the analysis read"),
			{ role: "assistant", content: JSON.stringify(cvSummary()) },
			{ role: "user", content: summaryRevision.render({ failed }) },
		]);
	});
});

describe("collectCvSummary", () => {
	it("reads and checks the answer of a batch that has ended", async () => {
		serveHaiku(cvSummary());

		expect(await collectCvSummary("msgbatch_1")).toEqual({
			answer: cvSummary(),
			failed: [],
			tokens: HAIKU_TOKENS,
		});
	});
});
