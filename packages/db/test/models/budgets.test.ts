import { newOrgId, newUserId } from "@test/fixtures";
import { type Applied, application, candidate } from "@test/seed";
import type { Stage } from "@xhire/common";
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

/** A fresh candidate's application to the same job; null when the job takes no more. */
async function applyTo(applied: Applied) {
	const { userId, cv } = await candidate();
	const made = await applications.apply({
		userId,
		jobId: applied.jobId,
		cvId: cv.id,
		salary: SALARY,
		locale: "ar",
	});
	if (made === null) return null;
	return { ...applied, applicationId: made.id };
}

/** Holds the stage for the application under a fresh id. */
function hold(applied: Applied, stage: Stage) {
	return transactions.hold({
		id: crypto.randomUUID(),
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
		amount: 1_000_000,
		note: "Test",
	});
}

describe("Budgets.get and set", () => {
	it("has no cap and nothing taken for a new job", async () => {
		const { orgId, jobId } = await application();

		expect(await budgets.get(orgId, jobId)).toEqual({
			jobId,
			caps: NO_CAPS,
			applications: 1,
			charged: {
				"candidate-analysis": 0,
				"screening-interview": 0,
				assessment: 0,
				"technical-interview": 0,
			},
		});
	});

	it("replaces every cap at once, a null lifting the stage's", async () => {
		const { orgId, jobId } = await application();

		await budgets.set({ orgId, jobId, caps: caps({ "candidate-analysis": 100, assessment: 15 }) });
		const replaced = await budgets.set({ orgId, jobId, caps: caps({ assessment: 0 }) });

		expect(replaced?.caps).toEqual(caps({ assessment: 0 }));
	});

	it("counts the candidates charged for each stage, a cancelled charge not among them", async () => {
		const first = await application();
		const second = await applyTo(first);
		if (second === null) throw new Error("the candidate should have applied");
		await fund(first);
		await hold(first, "candidate-analysis");
		const cancelled = await hold(second, "candidate-analysis");
		if (cancelled === null) throw new Error("the stage should be held");
		await transactions.cancel(cancelled.id);
		await hold(second, "screening-interview");

		const budget = await budgets.get(first.orgId, first.jobId);

		expect(budget?.applications).toBe(2);
		expect(budget?.charged).toMatchObject({ "candidate-analysis": 1, "screening-interview": 1 });
	});

	it("finds no budget for another organization's job, and sets none", async () => {
		const { orgId, jobId } = await application();
		const other = newOrgId();

		expect(await budgets.get(other, jobId)).toBeNull();
		expect(await budgets.set({ orgId: other, jobId, caps: caps({ assessment: 1 }) })).toBeNull();
		expect((await budgets.get(orgId, jobId))?.caps).toEqual(NO_CAPS);
	});

	it("refuses a negative or fractional cap", async () => {
		const { orgId, jobId } = await application();

		await expect(budgets.set({ orgId, jobId, caps: caps({ assessment: -1 }) })).rejects.toThrow();
		await expect(budgets.set({ orgId, jobId, caps: caps({ assessment: 1.5 }) })).rejects.toThrow();
	});
});

describe("candidate analysis's cap on applications", () => {
	it("stops taking applications once the job has as many as its cap", async () => {
		const first = await application();
		await budgets.set({
			orgId: first.orgId,
			jobId: first.jobId,
			caps: caps({ "candidate-analysis": 2 }),
		});

		expect(await budgets.isFull(first.jobId)).toBe(false);
		expect(await applyTo(first)).not.toBeNull();
		expect(await budgets.isFull(first.jobId)).toBe(true);
		expect(await applyTo(first)).toBeNull();
	});

	it("still gives a candidate who applied their application once the job is full", async () => {
		const { userId, cv } = await candidate();
		const { orgId, jobId } = await application();
		const mine = await applications.apply({
			userId,
			jobId,
			cvId: cv.id,
			salary: SALARY,
			locale: "ar",
		});
		await budgets.set({ orgId, jobId, caps: caps({ "candidate-analysis": 2 }) });

		const again = await applications.apply({
			userId,
			jobId,
			cvId: cv.id,
			salary: SALARY,
			locale: "ar",
		});

		expect(again?.id).toBe(mine?.id);
	});

	it("takes applications again once the cap is raised or lifted", async () => {
		const first = await application();
		await budgets.set({
			orgId: first.orgId,
			jobId: first.jobId,
			caps: caps({ "candidate-analysis": 1 }),
		});
		expect(await applyTo(first)).toBeNull();

		await budgets.set({ orgId: first.orgId, jobId: first.jobId, caps: NO_CAPS });

		expect(await applyTo(first)).not.toBeNull();
	});
});

describe("a stage's cap on charges", () => {
	it("holds no more candidates for a stage than its cap, the rest waiting for a raise", async () => {
		const first = await application();
		const second = await applyTo(first);
		if (second === null) throw new Error("the candidate should have applied");
		await fund(first);
		await budgets.set({ orgId: first.orgId, jobId: first.jobId, caps: caps({ assessment: 1 }) });

		expect(await hold(first, "assessment")).not.toBeNull();
		expect(await budgets.isStageFull({ jobId: first.jobId, stage: "assessment" })).toBe(true);
		expect(await hold(second, "assessment")).toBeNull();
		// Other stages are not capped.
		expect(await hold(second, "screening-interview")).not.toBeNull();

		await budgets.set({ orgId: first.orgId, jobId: first.jobId, caps: caps({ assessment: 2 }) });

		expect(await hold(second, "assessment")).not.toBeNull();
	});

	it("frees a cancelled charge's place under the cap", async () => {
		const first = await application();
		const second = await applyTo(first);
		if (second === null) throw new Error("the candidate should have applied");
		await fund(first);
		await budgets.set({ orgId: first.orgId, jobId: first.jobId, caps: caps({ assessment: 1 }) });
		const held = await hold(first, "assessment");
		if (held === null) throw new Error("the stage should be held");

		await transactions.cancel(held.id);

		expect(await budgets.isStageFull({ jobId: first.jobId, stage: "assessment" })).toBe(false);
		expect(await hold(second, "assessment")).not.toBeNull();
	});

	it("holds no analysis past a cap lowered under the applications already in", async () => {
		const first = await application();
		const second = await applyTo(first);
		if (second === null) throw new Error("the candidate should have applied");
		await fund(first);
		await hold(first, "candidate-analysis");

		await budgets.set({
			orgId: first.orgId,
			jobId: first.jobId,
			caps: caps({ "candidate-analysis": 1 }),
		});

		expect(await hold(second, "candidate-analysis")).toBeNull();
	});

	it("drops a deleted job's caps with it", async () => {
		const { orgId, jobId, applicationId } = await application();
		await budgets.set({ orgId, jobId, caps: caps({ assessment: 1 }) });

		await db.deleteFrom("applications").where("id", "=", applicationId).execute();
		await db.deleteFrom("jobs").where("id", "=", jobId).execute();

		const rows = await db.selectFrom("jobBudgets").selectAll().where("jobId", "=", jobId).execute();
		expect(rows).toEqual([]);
	});
});
