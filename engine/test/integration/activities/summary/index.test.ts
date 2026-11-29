/** What every stage's summary does the same, against D1 in memory and a local bucket. */
import { localBucket } from "@test/bucket";
import { application, memoryDb } from "@test/db";
import { cvSummary } from "@test/summary";
import { storage } from "@xhire/common";
import { models } from "@xhire/db/node";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { saveSummary, storeSummaryPrompt } from "@/activities/summary";

vi.mock("@aws-sdk/client-s3", () => import("@test/s3"));

/** The local bucket the engine writes, set before the first write. */
const { text, stubEnv } = await localBucket("xhire");

/** Points the engine at the bucket. */
beforeAll(stubEnv);

/** A database of its own for each test. */
beforeEach(() => {
	memoryDb();
});

describe("storeSummaryPrompt", () => {
	it("keeps the message Haiku reads", async () => {
		const applicationId = await application({ linkedin: null });
		const promptKey = storage.applications.analysis.prompts.summary.cv.prompt(applicationId);

		await storeSummaryPrompt({ promptKey, message: "# Job" });

		expect(text(promptKey)).toBe("# Job");
	});
});

describe("saveSummary", () => {
	it("saves the summary in each language, and keeps Haiku's whole answer beside what it read", async () => {
		const applicationId = await application({ linkedin: null });
		const answerKey = storage.applications.analysis.prompts.summary.cv.answer(applicationId);

		await saveSummary({
			applicationId,
			subject: "cv",
			answer: cvSummary(),
			answerKey,
			createdAt: 5,
		});

		expect(await models.summaries.ofApplication(applicationId)).toEqual([
			{
				applicationId,
				subject: "cv",
				version: 1,
				textByLocale: { en: "Backend engineer at two fintechs.", ar: "the same, in Arabic" },
				createdAt: 5,
			},
		]);
		const kept = text(answerKey);
		if (kept === null) throw new Error("The answer should be kept");
		expect(JSON.parse(kept)).toEqual(cvSummary());
	});
});
