import { application, memoryDb } from "@test/db";
import { fraction, points } from "@xhire/common";
import { models } from "@xhire/db/node";
import { beforeAll, describe, expect, it } from "vitest";

import { saveScore } from "@/activities/scoring";

beforeAll(() => {
	memoryDb();
});

describe("saveScore", () => {
	it("saves the stage's score, and replaces it when it runs again", async () => {
		const applicationId = await application({ linkedin: null });
		const score = {
			applicationId,
			stage: "analysis" as const,
			version: 1,
			score: points(87.5).toUnits(),
			confidence: fraction(0.8).toUnits(),
			parts: [],
			flags: ["empty-github" as const],
			createdAt: 5,
		};

		await saveScore(score);
		await saveScore({ ...score, createdAt: 9 });

		expect(await models.scores.get(applicationId, "analysis")).toEqual({
			...score,
			createdAt: 9,
		});
	});
});
