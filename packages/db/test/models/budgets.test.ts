import { newOrgId, newUserId } from "@test/fixtures";
import { type Applied, application, candidate } from "@test/seed";
import { egp, newTransactionId, type Stage } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { db } from "@/db";
import { Applications } from "@/models/applications";
import { Budgets } from "@/models/budgets";
import { Transactions } from "@/models/transactions";
import { type Caps, NO_CAPS } from "@/schemas/budgets";

const applications = new Applications();
const budgets = new Budgets();
const transactions = new Transactions();

/** The salary every test candidate asks for. */
const SALARY = { salaryMin: 20000, salaryMax: 30000 };

/** A fresh candidate's application to the same job. */
async function applyTo(applied: Applied) {
	const { userId, cv } = await candidate();
	const made = await applications.apply({
		userId,
		jobId: applied.jobId,
		cvId: cv.id,
		salary: SALARY,
	});
	return { ...applied, applicationId: made.id };
}

/** Holds the stage for the application under a fresh id. */
function hold(applied: Applied, stage: Stage) {
	return transactions.hold({
		id: newTransactionId(),
		applicationId: applied.applicationId,
		stage,
	});
}

/** Caps for these stages, none on the rest. */
function caps(capped: Partial<Caps>): Caps {
	return { ...NO_CAPS, ...capped };
}

/** Enough credit for every test here. */
async function fund(applied: Applied) {
	await transactions.grant({
		orgId: applied.orgId,
		actorId: newUserId(),
		amount: egp(10_000).units,
		note: "Test",
	});
}

describe("Budgets.get and set", () => {
	it("has no cap and nothing taken for a new job", async () => {
		const { orgId, jobId } = await application();

		expect(await budgets.readOrgJobBudget(orgId, jobId)).toEqual({
			jobId,
			capByStage: NO_CAPS,
			applications: 1,
			chargedCountByStage: {
				analysis: 0,
				screening: 0,
				assessment: 0,
				technical: 0,
			},
		});
	});

	it("replaces every cap at once, a null lifting the stage's", async () => {
		const { orgId, jobId } = await application();

		await budgets.replaceCaps({
			orgId,
			jobId,
			capByStage: caps({ analysis: 100, assessment: 15 }),
		});
		const replaced = await budgets.replaceCaps({
			orgId,
			jobId,
			capByStage: caps({ assessment: 0 }),
		});

		expect(replaced?.capByStage).toEqual(caps({ assessment: 0 }));
	});

	it("counts the candidates charged for each stage, a cancelled charge not among them", async () => {
		const first = await application();
		const second = await applyTo(first);
		await fund(first);
		await hold(first, "analysis");
		const cancelled = await hold(second, "analysis");
		if (cancelled === null) throw new Error("the stage should be held");
		await transactions.cancel(cancelled.id);
		await hold(second, "screening");

		const budget = await budgets.readOrgJobBudget(first.orgId, first.jobId);

		expect(budget?.applications).toBe(2);
		expect(budget?.chargedCountByStage).toMatchObject({ analysis: 1, screening: 1 });
	});

	it("finds no budget for another organization's job, and sets none", async () => {
		const { orgId, jobId } = await application();
		const other = newOrgId();

		expect(await budgets.readOrgJobBudget(other, jobId)).toBeNull();
		expect(
			await budgets.replaceCaps({ orgId: other, jobId, capByStage: caps({ assessment: 1 }) }),
		).toBeNull();
		expect((await budgets.readOrgJobBudget(orgId, jobId))?.capByStage).toEqual(NO_CAPS);
	});

	it("refuses a negative or fractional cap", async () => {
		const { orgId, jobId } = await application();

		await expect(
			budgets.replaceCaps({ orgId, jobId, capByStage: caps({ assessment: -1 }) }),
		).rejects.toThrow();
		await expect(
			budgets.replaceCaps({ orgId, jobId, capByStage: caps({ assessment: 1.5 }) }),
		).rejects.toThrow();
	});
});

describe("candidate analysis's cap", () => {
	it("takes applications however far past it the job is, as applying is free", async () => {
		const first = await application();
		await budgets.replaceCaps({
			orgId: first.orgId,
			jobId: first.jobId,
			capByStage: caps({ analysis: 1 }),
		});

		await applyTo(first);
		await applyTo(first);

		expect((await budgets.readOrgJobBudget(first.orgId, first.jobId))?.applications).toBe(3);
	});

	it("gives a candidate who applied their first application again", async () => {
		const { userId, cv } = await candidate();
		const { orgId, jobId } = await application();
		const mine = await applications.apply({ userId, jobId, cvId: cv.id, salary: SALARY });
		await budgets.replaceCaps({ orgId, jobId, capByStage: caps({ analysis: 1 }) });

		const again = await applications.apply({ userId, jobId, cvId: cv.id, salary: SALARY });

		expect(again).toEqual(mine);
	});
});

describe("a stage's cap on charges", () => {
	it("holds no more candidates for a stage than its cap, the rest waiting for a raise", async () => {
		const first = await application();
		const second = await applyTo(first);
		await fund(first);
		await budgets.replaceCaps({
			orgId: first.orgId,
			jobId: first.jobId,
			capByStage: caps({ assessment: 1 }),
		});

		expect(await hold(first, "assessment")).not.toBeNull();
		expect(await budgets.isStageFull({ jobId: first.jobId, stage: "assessment" })).toBe(true);
		expect(await hold(second, "assessment")).toBeNull();
		// Other stages are not capped.
		expect(await hold(second, "screening")).not.toBeNull();

		await budgets.replaceCaps({
			orgId: first.orgId,
			jobId: first.jobId,
			capByStage: caps({ assessment: 2 }),
		});

		expect(await hold(second, "assessment")).not.toBeNull();
	});

	it("frees a cancelled charge's place under the cap", async () => {
		const first = await application();
		const second = await applyTo(first);
		await fund(first);
		await budgets.replaceCaps({
			orgId: first.orgId,
			jobId: first.jobId,
			capByStage: caps({ assessment: 1 }),
		});
		const held = await hold(first, "assessment");
		if (held === null) throw new Error("the stage should be held");

		await transactions.cancel(held.id);

		expect(await budgets.isStageFull({ jobId: first.jobId, stage: "assessment" })).toBe(false);
		expect(await hold(second, "assessment")).not.toBeNull();
	});

	it("holds no analysis past a cap lowered under the applications already in", async () => {
		const first = await application();
		const second = await applyTo(first);
		await fund(first);
		await hold(first, "analysis");

		await budgets.replaceCaps({
			orgId: first.orgId,
			jobId: first.jobId,
			capByStage: caps({ analysis: 1 }),
		});

		expect(await hold(second, "analysis")).toBeNull();
	});

	it("drops a deleted job's caps with it", async () => {
		const { orgId, jobId, applicationId } = await application();
		await budgets.replaceCaps({ orgId, jobId, capByStage: caps({ assessment: 1 }) });

		await db.deleteFrom("applications").where("id", "=", applicationId).execute();
		await db.deleteFrom("jobs").where("id", "=", jobId).execute();

		const rows = await db.selectFrom("jobBudgets").selectAll().where("jobId", "=", jobId).execute();
		expect(rows).toEqual([]);
	});
});
