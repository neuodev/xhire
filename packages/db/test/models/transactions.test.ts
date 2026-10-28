import { newOrgId, newUserId } from "@test/fixtures";
import { type Applied, application, candidate } from "@test/seed";
import type { OrgId, Stage } from "@xhire/common";
import type { Insertable } from "kysely";
import { describe, expect, it, vi } from "vitest";

import { db, type Tables } from "@/db";
import { Applications } from "@/models/applications";
import { Transactions } from "@/models/transactions";

const applications = new Applications();
const transactions = new Transactions();

/** Free credit for the organisation, given by one of our admins. */
function grant(orgId: OrgId, amount: number) {
	return transactions.grant({ orgId, actorId: newUserId(), amount, note: "Pilot" });
}

/** What a hold is asked for. */
type Held = Parameters<Transactions["hold"]>[0];

/** Holds a stage of the application under a fresh id, as the engine's first attempt would. */
function hold(applied: Applied, stage: Stage) {
	return transactions.hold({
		id: crypto.randomUUID(),
		applicationId: applied.applicationId,
		stage,
	});
}

/** Another fresh candidate's application to the same job. */
async function sameJob(applied: Applied): Promise<Applied> {
	const { userId, cv } = await candidate();
	const salary = { salaryMin: 20000, salaryMax: 30000 };
	const made = await applications.apply({
		userId,
		jobId: applied.jobId,
		cvId: cv.id,
		salary,
		locale: "ar",
	});
	if (made === null) throw new Error("the candidate should have applied");
	return { ...applied, applicationId: made.id };
}

/** A purchase still waiting on its gateway, written as a gateway's callback would. */
async function pendingPurchase(orgId: OrgId, amount: number) {
	await db
		.insertInto("transactions")
		.values({
			id: crypto.randomUUID(),
			orgId,
			kind: "purchase",
			source: "gateway",
			status: "pending",
			amount,
			gateway: "paymob",
			gatewayReference: crypto.randomUUID(),
			createdAt: Date.now(),
		})
		.execute();
}

describe("Transactions.grant", () => {
	it("gives free credit, settled at once, with who gave it and why", async () => {
		const orgId = newOrgId();
		const actorId = newUserId();

		const given = await transactions.grant({ orgId, actorId, amount: 50_000, note: " Pilot " });

		expect(given).toMatchObject({
			orgId,
			kind: "grant",
			source: "admin",
			status: "settled",
			amount: 50_000,
			actorId,
			note: "Pilot",
			stage: null,
		});
		expect(given.resolvedAt).toBe(given.createdAt);
		expect(await transactions.balance(orgId)).toEqual({
			orgId,
			balance: 50_000,
			held: 0,
			available: 50_000,
		});
	});

	it("refuses nothing, a debit, a fraction of a piastre and no reason", async () => {
		const orgId = newOrgId();
		const actorId = newUserId();

		await expect(transactions.grant({ orgId, actorId, amount: 0, note: "x" })).rejects.toThrow();
		await expect(transactions.grant({ orgId, actorId, amount: -100, note: "x" })).rejects.toThrow();
		await expect(transactions.grant({ orgId, actorId, amount: 0.5, note: "x" })).rejects.toThrow();
		await expect(transactions.grant({ orgId, actorId, amount: 100, note: "  " })).rejects.toThrow();
		expect(await transactions.history({ orgId, limit: 10 })).toEqual([]);
	});
});

describe("Transactions.hold", () => {
	it("sets the stage's price aside from the job's organisation as a pending charge", async () => {
		const applied = await application();
		await grant(applied.orgId, 10_000);

		const charge = await hold(applied, "screening-interview");

		expect(charge).toMatchObject({
			orgId: applied.orgId,
			kind: "charge",
			source: "system",
			status: "pending",
			amount: -6_000,
			jobId: applied.jobId,
			applicationId: applied.applicationId,
			stage: "screening-interview",
			resolvedAt: null,
		});
		// 10,000 - 6,000 held: the balance stays until the charge is settled.
		expect(await transactions.balance(applied.orgId)).toEqual({
			orgId: applied.orgId,
			balance: 10_000,
			held: 6_000,
			available: 4_000,
		});
	});

	it("holds nothing when the available credit falls short of the price", async () => {
		const applied = await application();
		await grant(applied.orgId, 799);

		expect(await hold(applied, "candidate-analysis")).toBeNull();
		expect(await transactions.balance(applied.orgId)).toMatchObject({ held: 0, available: 799 });
	});

	it("holds exactly the price the available credit covers, to the piastre", async () => {
		const applied = await application();
		await grant(applied.orgId, 800);

		expect(await hold(applied, "candidate-analysis")).not.toBeNull();
		expect(await transactions.balance(applied.orgId)).toMatchObject({ available: 0 });
	});

	it("holds nothing for an application that does not exist", async () => {
		expect(
			await transactions.hold({
				id: crypto.randomUUID(),
				applicationId: crypto.randomUUID(),
				stage: "candidate-analysis",
			}),
		).toBeNull();
	});

	it("lets candidates entering together take only the credit there is", async () => {
		const first = await application();
		const others = await Promise.all([sameJob(first), sameJob(first)]);
		// Enough for one candidate analysis (800), not two.
		await grant(first.orgId, 1_000);

		const held = await Promise.all(
			[first, ...others].map((applied) => hold(applied, "candidate-analysis")),
		);

		expect(held.filter((charge) => charge !== null)).toHaveLength(1);
		expect(await transactions.balance(first.orgId)).toMatchObject({ held: 800, available: 200 });
	});

	it("charges a stage once, however often it is held and under whatever id", async () => {
		const applied = await application();
		await grant(applied.orgId, 10_000);
		const args: Held = {
			id: crypto.randomUUID(),
			applicationId: applied.applicationId,
			stage: "assessment",
		};

		const charge = await transactions.hold(args);
		expect(await transactions.hold(args)).toEqual(charge);
		expect(await hold(applied, "assessment")).toEqual(charge);

		expect(await transactions.balance(applied.orgId)).toMatchObject({ held: 1_200 });
	});

	it("gives the stage's settled charge when held again after it was spent", async () => {
		const applied = await application();
		await grant(applied.orgId, 10_000);
		const charge = await hold(applied, "candidate-analysis");
		if (charge === null) throw new Error("the stage should be held");
		await transactions.settle(charge.id);

		expect(await hold(applied, "candidate-analysis")).toMatchObject({
			id: charge.id,
			status: "settled",
		});
		expect(await transactions.balance(applied.orgId)).toMatchObject({ balance: 9_200, held: 0 });
	});

	it("lets the stage be held again once its charge is cancelled", async () => {
		const applied = await application();
		await grant(applied.orgId, 10_000);
		const first = await hold(applied, "candidate-analysis");
		if (first === null) throw new Error("the stage should be held");
		await transactions.cancel(first.id);

		const again = await hold(applied, "candidate-analysis");

		expect(again).toMatchObject({ status: "pending", amount: -800 });
		expect(again?.id).not.toBe(first.id);
	});

	it("charges each stage of the application on its own", async () => {
		const applied = await application();
		await grant(applied.orgId, 50_000);

		await hold(applied, "candidate-analysis");
		await hold(applied, "screening-interview");
		await hold(applied, "assessment");
		await hold(applied, "technical-interview");

		// 800 + 6,000 + 1,200 + 22,000
		expect(await transactions.balance(applied.orgId)).toMatchObject({ held: 30_000 });
	});
});

describe("Transactions.settle and cancel", () => {
	it("spends a settled charge, and leaves it as it is when settled or cancelled again", async () => {
		const applied = await application();
		await grant(applied.orgId, 10_000);
		const charge = await hold(applied, "candidate-analysis");
		if (charge === null) throw new Error("the stage should be held");

		await transactions.settle(charge.id);
		const [settled] = await transactions.history({ orgId: applied.orgId, limit: 1 });
		await transactions.settle(charge.id);
		await transactions.cancel(charge.id);

		expect(settled).toMatchObject({ id: charge.id, status: "settled" });
		expect(settled?.resolvedAt).toEqual(expect.any(Number));
		expect(await transactions.history({ orgId: applied.orgId, limit: 1 })).toEqual([settled]);
		expect(await transactions.balance(applied.orgId)).toEqual({
			orgId: applied.orgId,
			balance: 9_200,
			held: 0,
			available: 9_200,
		});
	});

	it("frees a cancelled charge's credit, and leaves it cancelled when settled after", async () => {
		const applied = await application();
		await grant(applied.orgId, 10_000);
		const charge = await hold(applied, "screening-interview");
		if (charge === null) throw new Error("the stage should be held");

		await transactions.cancel(charge.id);
		await transactions.settle(charge.id);

		const [cancelled] = await transactions.history({ orgId: applied.orgId, limit: 1 });
		expect(cancelled).toMatchObject({ id: charge.id, status: "cancelled" });
		expect(await transactions.balance(applied.orgId)).toMatchObject({
			balance: 10_000,
			held: 0,
			available: 10_000,
		});
	});

	it("settles a pending purchase into the balance", async () => {
		const orgId = newOrgId();
		await pendingPurchase(orgId, 20_000);
		const [purchase] = await transactions.history({ orgId, limit: 1 });
		if (purchase === undefined) throw new Error("the purchase should be recorded");

		await transactions.settle(purchase.id);

		expect(await transactions.balance(orgId)).toMatchObject({ balance: 20_000, available: 20_000 });
	});
});

describe("Transactions.balances", () => {
	it("works out each organisation's credit, in the order asked, zero for one with none", async () => {
		const applied = await application();
		const other = newOrgId();
		const none = newOrgId();
		await grant(applied.orgId, 50_000);
		await grant(other, 1_000);
		const analysis = await hold(applied, "candidate-analysis");
		if (analysis === null) throw new Error("the stage should be held");
		await transactions.settle(analysis.id);
		await hold(applied, "screening-interview");
		await pendingPurchase(applied.orgId, 10_000);

		expect(await transactions.balances([none, applied.orgId, other])).toEqual([
			{ orgId: none, balance: 0, held: 0, available: 0 },
			// 50,000 - 800 settled; 6,000 held; the pending purchase counts for nothing yet.
			{ orgId: applied.orgId, balance: 49_200, held: 6_000, available: 43_200 },
			{ orgId: other, balance: 1_000, held: 0, available: 1_000 },
		]);
	});

	it("works out nothing for no organisation", async () => {
		expect(await transactions.balances([])).toEqual([]);
	});
});

describe("Transactions.history", () => {
	it("gives the organisation's latest transactions, the newest first, up to the limit", async () => {
		const orgId = newOrgId();
		const first = await grant(orgId, 100);
		const second = await grant(orgId, 200);
		const third = await grant(orgId, 300);
		await grant(newOrgId(), 400);

		expect(await transactions.history({ orgId, limit: 10 })).toEqual([third, second, first]);
		expect(await transactions.history({ orgId, limit: 2 })).toEqual([third, second]);
	});

	it("refuses a limit that is not a positive whole number", async () => {
		const orgId = newOrgId();
		await expect(transactions.history({ orgId, limit: 0 })).rejects.toThrow();
		await expect(transactions.history({ orgId, limit: 1.5 })).rejects.toThrow();
	});
});

describe("Transactions.page", () => {
	it("pages the organisation's transactions, the latest first, each once", async () => {
		const orgId = newOrgId();
		/** Each grant a second after the one before, so the latest is the last given. */
		const now = vi.spyOn(Date, "now");
		for (const [at, amount] of [100, 200, 300].entries()) {
			now.mockReturnValue(1_700_000_000_000 + at * 1000);
			await grant(orgId, amount);
		}
		now.mockRestore();

		const first = await transactions.page({ orgId, limit: 2, after: null });
		const second = await transactions.page({ orgId, limit: 2, after: first.next });

		expect(first.items.map(({ amount }) => amount)).toEqual([300, 200]);
		expect(second).toMatchObject({ items: [{ amount: 100 }], next: null });
		expect(await transactions.page({ orgId: newOrgId(), limit: 2, after: null })).toEqual({
			items: [],
			next: null,
		});
	});
});

describe("Transactions.ofApplication", () => {
	it("gives the application's charges, the oldest first, whatever became of them", async () => {
		const applied = await application();
		await grant(applied.orgId, 50_000);
		const analysis = await hold(applied, "candidate-analysis");
		const interview = await hold(applied, "screening-interview");
		if (analysis === null || interview === null) throw new Error("the stages should be held");
		await transactions.settle(analysis.id);
		await transactions.cancel(interview.id);
		await hold(await sameJob(applied), "candidate-analysis");

		expect(await transactions.ofApplication(applied.applicationId)).toMatchObject([
			{ id: analysis.id, stage: "candidate-analysis", status: "settled" },
			{ id: interview.id, stage: "screening-interview", status: "cancelled" },
		]);
	});

	it("gives nothing for an application with no charge, and refuses an id no uuid", async () => {
		expect(await transactions.ofApplication(crypto.randomUUID())).toEqual([]);
		await expect(transactions.ofApplication("nope")).rejects.toThrow();
	});
});

describe("Transactions.usage", () => {
	/** Holds and settles the stage for each application: each candidate gone through it. */
	async function spend(stage: Stage, ...applied: Applied[]) {
		await Promise.all(
			applied.map(async (each) => {
				const charge = await hold(each, stage);
				if (charge === null) throw new Error("the stage should be held");
				await transactions.settle(charge.id);
			}),
		);
	}

	it("adds up the settled charges per job and stage, in role, job and stage order", async () => {
		const orgId = newOrgId();
		const frontend = await application(orgId);
		const colleague = await sameJob(frontend);
		const backend = await application(orgId);
		await db
			.updateTable("jobs")
			.set({ role: "Backend Engineer" })
			.where("id", "=", backend.jobId)
			.execute();
		await grant(orgId, 100_000);
		const from = Date.now();
		await spend("screening-interview", frontend);
		await spend("candidate-analysis", frontend, colleague);
		await spend("candidate-analysis", backend);
		// Held, never settled: nothing spent yet.
		await hold(backend, "screening-interview");
		// Cancelled: nothing spent.
		const cancelled = await hold(colleague, "screening-interview");
		if (cancelled === null) throw new Error("the stage should be held");
		await transactions.cancel(cancelled.id);

		expect(await transactions.usage({ orgId, from, to: Date.now() + 1 })).toEqual([
			{
				jobId: backend.jobId,
				role: "Backend Engineer",
				stage: "candidate-analysis",
				candidates: 1,
				spent: 800,
			},
			{
				jobId: frontend.jobId,
				role: "Frontend Engineer",
				stage: "candidate-analysis",
				candidates: 2,
				spent: 1_600,
			},
			{
				jobId: frontend.jobId,
				role: "Frontend Engineer",
				stage: "screening-interview",
				candidates: 1,
				spent: 6_000,
			},
		]);
	});

	it("counts a charge from the moment it was settled, up to but not including `to`", async () => {
		const applied = await application();
		await grant(applied.orgId, 10_000);
		await spend("candidate-analysis", applied);
		const [charge] = await transactions.history({ orgId: applied.orgId, limit: 1 });
		if (charge === undefined || charge.resolvedAt === null)
			throw new Error("the charge should be settled");
		const settledAt = charge.resolvedAt;

		const within = await transactions.usage({
			orgId: applied.orgId,
			from: settledAt,
			to: settledAt + 1,
		});
		const before = await transactions.usage({ orgId: applied.orgId, from: 0, to: settledAt });

		expect(within).toHaveLength(1);
		expect(before).toEqual([]);
	});

	it("keeps a deleted job's spending, unlinked, after every job still there", async () => {
		const orgId = newOrgId();
		const kept = await application(orgId);
		const deleted = await application(orgId);
		await grant(orgId, 10_000);
		const from = Date.now();
		await spend("candidate-analysis", deleted, kept);

		await db.deleteFrom("applications").where("id", "=", deleted.applicationId).execute();
		await db.deleteFrom("jobs").where("id", "=", deleted.jobId).execute();

		expect(await transactions.usage({ orgId, from, to: Date.now() + 1 })).toEqual([
			expect.objectContaining({ jobId: kept.jobId, candidates: 1 }),
			{ jobId: null, role: null, stage: "candidate-analysis", candidates: 1, spent: 800 },
		]);
		expect(await transactions.balance(orgId)).toMatchObject({ balance: 8_400 });
	});
});

describe("the ledger's rules", () => {
	/** A row as a test writes it straight to the table, to check what the table refuses. */
	function row(orgId: OrgId): Insertable<Tables["transactions"]> {
		return {
			id: crypto.randomUUID(),
			orgId,
			kind: "grant",
			source: "admin",
			status: "settled",
			amount: 100,
			actorId: newUserId(),
			note: "Pilot",
			createdAt: 1,
			resolvedAt: 1,
		};
	}

	/** What turns a row into a charge, but for its stage and sign. */
	const charge: Partial<Insertable<Tables["transactions"]>> = {
		kind: "charge",
		source: "system",
		actorId: null,
		note: null,
	};

	it("refuses an admin's grant without a reason, and a pending grant", async () => {
		const orgId = newOrgId();
		await expect(
			db
				.insertInto("transactions")
				.values({ ...row(orgId), note: null })
				.execute(),
		).rejects.toThrow();
		await expect(
			db
				.insertInto("transactions")
				.values({ ...row(orgId), status: "pending", resolvedAt: null })
				.execute(),
		).rejects.toThrow();
	});

	it("refuses a charge that adds credit, and one with no stage", async () => {
		const orgId = newOrgId();
		await expect(
			db
				.insertInto("transactions")
				.values({ ...row(orgId), ...charge, stage: "assessment" })
				.execute(),
		).rejects.toThrow();
		await expect(
			db
				.insertInto("transactions")
				.values({ ...row(orgId), ...charge, amount: -100 })
				.execute(),
		).rejects.toThrow();
	});

	it("credits a gateway's payment once, however often it calls back", async () => {
		const orgId = newOrgId();
		const payment: Insertable<Tables["transactions"]> = {
			...row(orgId),
			kind: "purchase",
			source: "gateway",
			actorId: null,
			note: null,
			gateway: "paymob",
			gatewayReference: "txn_1",
		};
		await db.insertInto("transactions").values(payment).execute();

		await expect(
			db
				.insertInto("transactions")
				.values({ ...payment, id: crypto.randomUUID() })
				.execute(),
		).rejects.toThrow();
	});
});
