import { application } from "@test/seed";
import { fraction, points } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { db } from "@/db";
import { Scores } from "@/models/scores";
import type { StageScore } from "@/schemas/scores";

const scores = new Scores();

/** A stage's score, with one question answered. */
const SCORE: Omit<StageScore, "applicationId"> = {
	stage: "analysis",
	version: 1,
	score: points(87.5).units,
	confidence: fraction(0.8).units,
	parts: [
		{
			id: "experience-relevance",
			weight: points(20).units,
			value: fraction(0.94).units,
		},
	],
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
		await scores.save({
			...SCORE,
			applicationId,
			score: points.zero.units,
			flags: ["empty-github"],
			createdAt: 2,
		});

		expect(await scores.get(applicationId, "analysis")).toMatchObject({
			score: points.zero.units,
			flags: ["empty-github"],
			createdAt: 2,
		});
	});

	it("keeps no score when nothing could be read of the candidate", async () => {
		const { applicationId } = await application();

		await scores.save({
			...SCORE,
			applicationId,
			score: null,
			confidence: fraction.zero.units,
			parts: [],
		});

		expect(await scores.get(applicationId, "analysis")).toMatchObject({ score: null });
	});

	it("refuses a score out of range", async () => {
		const { applicationId } = await application();

		await expect(
			scores.save({ ...SCORE, applicationId, score: points(101).units }),
		).rejects.toThrow();
		await expect(
			scores.save({ ...SCORE, applicationId, confidence: fraction(1.5).units }),
		).rejects.toThrow();
	});

	it("keeps whole numbers in the table", async () => {
		const { applicationId } = await application();

		await scores.save({ ...SCORE, applicationId });

		const row = await db
			.selectFrom("stageScores")
			.select(["score", "confidence", "parts"])
			.where("applicationId", "=", applicationId)
			.executeTakeFirstOrThrow();
		expect(row).toEqual({
			score: 8_750,
			confidence: 8_000,
			parts: '[{"id":"experience-relevance","weight":2000,"value":9400}]',
		});
	});
});
