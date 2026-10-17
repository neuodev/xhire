import { application, memoryDb } from "@test/db";
import { models, type Screening } from "@xhire/db/node";
import { beforeAll, describe, expect, it } from "vitest";

import { saveScreening } from "@/activities/screening";

beforeAll(() => {
	memoryDb();
});

describe("saveScreening", () => {
	it("saves what screening found, readable back through the models", async () => {
		const applicationId = await application({ linkedin: null });
		const screening: Screening = {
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

		await saveScreening(screening);

		expect(await models.screenings.get(applicationId, "cv")).toEqual(screening);
	});
});
