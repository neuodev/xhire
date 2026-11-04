import { application, memoryDb } from "@test/db";
import { type Analysis, models } from "@xhire/db/node";
import { beforeAll, describe, expect, it } from "vitest";

import { saveAnalysis } from "@/activities/screening";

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
				silence: null,
				answers: { seniority: { senior: 1 } },
				prompt: `prompts/${applicationId}/cv.txt`,
			},
		};

		await saveAnalysis(analysis);

		expect(await models.analyses.ofApplication(applicationId)).toEqual([analysis]);
	});
});
