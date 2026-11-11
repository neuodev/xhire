import { newUserId } from "@test/fixtures";
import { type Applied, application } from "@test/seed";
import { egp, fraction, newJobId, newTransactionId, points, type Stage } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { Budgets } from "@/models/budgets";
import { Jobs } from "@/models/jobs";
import { Rounds } from "@/models/rounds";
import { Scores } from "@/models/scores";
import { Transactions } from "@/models/transactions";
import { NO_CAPS } from "@/schemas/budgets";
import type { StageScore } from "@/schemas/scores";

const budgets = new Budgets();
const jobs = new Jobs();
const rounds = new Rounds();
const scores = new Scores();
const transactions = new Transactions();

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

/** Gives the application's organisation free credit. */
function grant(applied: Applied, amount: number) {
	return transactions.grant({
		orgId: applied.orgId,
		actorId: newUserId(),
		amount: egp(amount).units,
		note: "Pilot",
	});
}

/** Holds the stage's charge for the application. */
async function hold(applied: Applied, stage: Stage) {
	const charge = await transactions.hold({
		id: newTransactionId(),
		applicationId: applied.applicationId,
		stage,
	});
	if (charge === null) throw new Error("the stage should be held");
	return charge;
}

/** What the round reads of the application's job. */
async function readRound(applied: Applied) {
	const round = await rounds.readRoundData(applied.jobId);
	if (round === null) throw new Error("the job should exist");
	return round;
}

describe("Rounds.readRoundData", () => {
	it("reads the job's status, caps, charges, credit and scores in one go", async () => {
		const applied = await application();
		const capByStage = { ...NO_CAPS, assessment: 15 };
		await budgets.replaceCaps({ orgId: applied.orgId, jobId: applied.jobId, capByStage });
		await grant(applied, 300);
		await transactions.settle((await hold(applied, "analysis")).id);
		await hold(applied, "screening");
		const score = { ...SCORE, applicationId: applied.applicationId };
		await scores.save(score);

		expect(await readRound(applied)).toEqual({
			status: "open",
			capByStage,
			chargedCountByStage: { analysis: 1, screening: 1, assessment: 0, technical: 0 },
			available: egp(220).units,
			scores: [score],
		});
	});

	it("agrees with the organisation's balance", async () => {
		const applied = await application();
		await grant(applied, 300);
		await transactions.settle((await hold(applied, "analysis")).id);
		await hold(applied, "screening");

		const balance = await transactions.readBalance(applied.orgId);

		expect((await readRound(applied)).available).toBe(balance.available);
	});

	it("counts the credit of the whole organisation, and no cancelled charge", async () => {
		const applied = await application();
		const sibling = await application(applied.orgId);
		await grant(applied, 100);
		await transactions.cancel((await hold(applied, "analysis")).id);
		await hold(sibling, "analysis");

		const round = await readRound(applied);

		expect(round.available).toBe(egp(80).units);
		expect(round.chargedCountByStage.analysis).toBe(0);
	});

	it("reads every score of the job's applications, and only the job's", async () => {
		const mine = await application();
		const other = await application();
		const analysis = { ...SCORE, applicationId: mine.applicationId };
		const screening = { ...analysis, stage: "screening" } as const;
		await scores.save(analysis);
		await scores.save(screening);
		await scores.save({ ...SCORE, applicationId: other.applicationId });

		const round = await readRound(mine);

		expect(round.scores).toHaveLength(2);
		expect(round.scores).toEqual(expect.arrayContaining([analysis, screening]));
	});

	it("reads a job with no credit, charges or scores as none", async () => {
		const applied = await application();

		expect(await readRound(applied)).toEqual({
			status: "open",
			capByStage: NO_CAPS,
			chargedCountByStage: { analysis: 0, screening: 0, assessment: 0, technical: 0 },
			available: egp.zero.units,
			scores: [],
		});
	});

	it("reads a closed job's status", async () => {
		const applied = await application();
		await jobs.close(applied.orgId, applied.jobId);

		expect((await readRound(applied)).status).toBe("closed");
	});

	it("reads no such job as null", async () => {
		expect(await rounds.readRoundData(newJobId())).toBeNull();
	});
});
