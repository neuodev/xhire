import { application, memoryDb } from "@test/db";
import { type Analysis, models } from "@xhire/db/node";
import { beforeAll, describe, expect, it } from "vitest";

import { saveAnalysis } from "@/activities/analysis";

beforeAll(() => {
	memoryDb();
});

describe("saveAnalysis", () => {
	it("saves what analysis found, readable back through the models", async () => {
		const applicationId = await application({ linkedin: null });
		const analysis: Analysis = {
			applicationId,
			source: "cv",
			version: 1,
			createdAt: 1,
			report: {
				skipped: null,
				answers: { seniority: { senior: 1 } },
				prompt: `applications/${applicationId}/analysis/prompts/cv/prompt.txt`,
			},
		};

		await saveAnalysis(analysis);

		expect(await models.analyses.ofApplication(applicationId)).toEqual([analysis]);
	});
});
