import { application } from "@test/seed";
import { describe, expect, it } from "vitest";

import { Scores } from "@/models/scores";
import type { StageScore } from "@/schemas/scores";

const scores = new Scores();

/** A stage's score, with one question answered. */
const SCORE: Omit<StageScore, "applicationId"> = {
	stage: "analysis",
	version: 1,
	score: 87.5,
	confidence: 0.8,
	parts: [{ id: "experience-relevance", weight: 20, value: 0.94 }],
	flags: [],
	createdAt: 1,
};

describe("Scores", () => {
	it("saves what a stage's score came to, and reads it back", async () => {
		const { applicationId } = await application();
		const score = { ...SCORE, applicationId };

		await scores.save(score);

		expect(await scores.get(applicationId, "analysis")).toEqual(score);
	});

	it("has nothing before it was scored, and keeps each stage apart", async () => {
		const { applicationId } = await application();

		expect(await scores.get(applicationId, "analysis")).toBeNull();

		await scores.save({ ...SCORE, applicationId });

		expect(await scores.get(applicationId, "assessment")).toBeNull();
	});

	it("replaces an earlier score of the same stage", async () => {
		const { applicationId } = await application();

		await scores.save({ ...SCORE, applicationId });
		await scores.save({ ...SCORE, applicationId, score: 0, flags: ["empty-github"], createdAt: 2 });

		expect(await scores.get(applicationId, "analysis")).toMatchObject({
			score: 0,
			flags: ["empty-github"],
			createdAt: 2,
		});
	});

	it("keeps no score when nothing could be read of the candidate", async () => {
		const { applicationId } = await application();

		await scores.save({ ...SCORE, applicationId, score: null, confidence: 0, parts: [] });

		expect(await scores.get(applicationId, "analysis")).toMatchObject({ score: null });
	});

	it("refuses a score out of range", async () => {
		const { applicationId } = await application();

		await expect(scores.save({ ...SCORE, applicationId, score: 101 })).rejects.toThrow();
		await expect(scores.save({ ...SCORE, applicationId, confidence: 1.5 })).rejects.toThrow();
	});
});
