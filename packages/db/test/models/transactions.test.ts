import { newOrgId, newUserId } from "@test/fixtures";
import { type Applied, application, candidate } from "@test/seed";
import {
	type Egp,
	type EgpQ,
	egp,
	newApplicationId,
	newTransactionId,
	type OrgId,
	type Stage,
} from "@xhire/common";
import type { Insertable } from "kysely";
import { times } from "remeda";
import { describe, expect, it, vi } from "vitest";

import { db, type Tables } from "@/db";
import { Applications } from "@/models/applications";
import { Transactions } from "@/models/transactions";

/** An application no row holds. */
const UNKNOWN_APPLICATION = newApplicationId();

const applications = new Applications();
const transactions = new Transactions();

/** Free credit for the organisation, given by one of our admins. */
function grant(orgId: OrgId, amount: EgpQ) {
	return transactions.grant({
		orgId,
		actorId: newUserId(),
		amount: amount.units,
		note: "Pilot",
	});
}

/** What a hold is asked for. */
type Held = Parameters<Transactions["hold"]>[0];

/** Holds a stage of the application under a fresh id, as the engine's first attempt would. */
function hold(applied: Applied, stage: Stage) {
	return transactions.hold({
		id: newTransactionId(),
		applicationId: applied.applicationId,
		stage,
	});
}

/** Another fresh candidate's application to the same job. */
async function sameJob(applied: Applied): Promise<Applied> {
	const { userId, cv } = await candidate();
	const salary = { salaryMin: 20000, salaryMax: 30000 };
	const made = await applications.apply({ userId, jobId: applied.jobId, cvId: cv.id, salary });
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

		const given = await transactions.grant({
			orgId,
			actorId,
			amount: egp(500).units,
			note: " Pilot ",
		});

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
		expect(await transactions.readBalance(orgId)).toEqual({
			orgId,
			balance: 50_000,
			held: 0,
			available: 50_000,
		});
	});

	it("refuses nothing, a debit and no reason", async () => {
		const orgId = newOrgId();
		const actorId = newUserId();

		const refuse = (amount: Egp, note: string) =>
			expect(transactions.grant({ orgId, actorId, amount, note })).rejects.toThrow();

		await refuse(egp.zero.units, "x");
		await refuse(egp(-1).units, "x");
		await refuse(egp(1).units, "  ");
		expect(await transactions.readHistory({ orgId, limit: 10 })).toEqual([]);
	});
});

describe("Transactions.readPendingCharge", () => {
	it("finds the stage's charge only while it is pending", async () => {
		const applied = await application();
		await grant(applied.orgId, egp(100));
		const stage = "screening";
		const { applicationId } = applied;

		expect(await transactions.readPendingCharge({ applicationId, stage })).toBeNull();

		const charge = await hold(applied, stage);
		expect(await transactions.readPendingCharge({ applicationId, stage })).toEqual(charge);
		expect(await transactions.readPendingCharge({ applicationId, stage: "technical" })).toBeNull();

		if (charge === null) throw new Error("the stage should be held");
		await transactions.settle(charge.id);
		expect(await transactions.readPendingCharge({ applicationId, stage })).toBeNull();
	});
});

describe("Transactions.hold", () => {
	it("sets the stage's price aside from the job's organisation as a pending charge", async () => {
		const applied = await application();
		await grant(applied.orgId, egp(100));

		const charge = await hold(applied, "screening");

		expect(charge).toMatchObject({
			orgId: applied.orgId,
			kind: "charge",
			source: "system",
			status: "pending",
			amount: -6_000,
			jobId: applied.jobId,
			applicationId: applied.applicationId,
			stage: "screening",
			resolvedAt: null,
		});
		// 10,000 - 6,000 held: the balance stays until the charge is settled.
		expect(await transactions.readBalance(applied.orgId)).toEqual({
			orgId: applied.orgId,
			balance: 10_000,
			held: 6_000,
			available: 4_000,
		});
	});

	it("holds nothing when the available credit falls short of the price", async () => {
		const applied = await application();
		await grant(applied.orgId, egp(19.99));

		expect(await hold(applied, "analysis")).toBeNull();
		expect(await transactions.readBalance(applied.orgId)).toMatchObject({
			held: 0,
			available: 1_999,
		});
	});

	it("holds exactly the price the available credit covers, to the piastre", async () => {
		const applied = await application();
		await grant(applied.orgId, egp(20));

		expect(await hold(applied, "analysis")).not.toBeNull();
		expect(await transactions.readBalance(applied.orgId)).toMatchObject({ available: 0 });
	});

	it("holds nothing for an application that does not exist", async () => {
		expect(
			await transactions.hold({
				id: newTransactionId(),
				applicationId: UNKNOWN_APPLICATION,
				stage: "analysis",
			}),
		).toBeNull();
	});

	it("lets candidates entering together take only the credit there is", async () => {
		const first = await application();
		const others = await Promise.all([sameJob(first), sameJob(first)]);
		// Enough for one candidate analysis (2,000), not two.
		await grant(first.orgId, egp(30));

		const held = await Promise.all([first, ...others].map((applied) => hold(applied, "analysis")));

		expect(held.filter((charge) => charge !== null)).toHaveLength(1);
		expect(await transactions.readBalance(first.orgId)).toMatchObject({
			held: 2_000,
			available: 1_000,
		});
	});

	it("charges a stage once, however often it is held and under whatever id", async () => {
		const applied = await application();
		await grant(applied.orgId, egp(100));
		const args: Held = {
			id: newTransactionId(),
			applicationId: applied.applicationId,
			stage: "assessment",
		};

		const charge = await transactions.hold(args);
		expect(await transactions.hold(args)).toEqual(charge);
		expect(await hold(applied, "assessment")).toEqual(charge);

		expect(await transactions.readBalance(applied.orgId)).toMatchObject({ held: 3_500 });
	});

	it("gives the stage's settled charge when held again after it was spent", async () => {
		const applied = await application();
		await grant(applied.orgId, egp(100));
		const charge = await hold(applied, "analysis");
		if (charge === null) throw new Error("the stage should be held");
		await transactions.settle(charge.id);

		expect(await hold(applied, "analysis")).toMatchObject({
			id: charge.id,
			status: "settled",
		});
		expect(await transactions.readBalance(applied.orgId)).toMatchObject({
			balance: 8_000,
			held: 0,
		});
	});

	it("lets the stage be held again once its charge is cancelled", async () => {
		const applied = await application();
		await grant(applied.orgId, egp(100));
		const first = await hold(applied, "analysis");
		if (first === null) throw new Error("the stage should be held");
		await transactions.cancel(first.id);

		const again = await hold(applied, "analysis");

		expect(again).toMatchObject({ status: "pending", amount: -2_000 });
		expect(again?.id).not.toBe(first.id);
	});

	it("charges each stage of the application on its own", async () => {
		const applied = await application();
		await grant(applied.orgId, egp(500));

		await hold(applied, "analysis");
		await hold(applied, "screening");
		await hold(applied, "assessment");
		await hold(applied, "technical");

		// 2,000 + 6,000 + 3,500 + 22,000
		expect(await transactions.readBalance(applied.orgId)).toMatchObject({ held: 33_500 });
	});
});

describe("Transactions.settle and cancel", () => {
	it("spends a settled charge, and leaves it as it is when settled or cancelled again", async () => {
		const applied = await application();
		await grant(applied.orgId, egp(100));
		const charge = await hold(applied, "analysis");
		if (charge === null) throw new Error("the stage should be held");

		await transactions.settle(charge.id);
		const [settled] = await transactions.readHistory({ orgId: applied.orgId, limit: 1 });
		await transactions.settle(charge.id);
		await transactions.cancel(charge.id);

		expect(settled).toMatchObject({ id: charge.id, status: "settled" });
		expect(settled?.resolvedAt).toEqual(expect.any(Number));
		expect(await transactions.readHistory({ orgId: applied.orgId, limit: 1 })).toEqual([settled]);
		expect(await transactions.readBalance(applied.orgId)).toEqual({
			orgId: applied.orgId,
			balance: 8_000,
			held: 0,
			available: 8_000,
		});
	});

	it("frees a cancelled charge's credit, and leaves it cancelled when settled after", async () => {
		const applied = await application();
		await grant(applied.orgId, egp(100));
		const charge = await hold(applied, "screening");
		if (charge === null) throw new Error("the stage should be held");

		await transactions.cancel(charge.id);
		await transactions.settle(charge.id);

		const [cancelled] = await transactions.readHistory({ orgId: applied.orgId, limit: 1 });
		expect(cancelled).toMatchObject({ id: charge.id, status: "cancelled" });
		expect(await transactions.readBalance(applied.orgId)).toMatchObject({
			balance: 10_000,
			held: 0,
			available: 10_000,
		});
	});

	it("settles a pending purchase into the balance", async () => {
		const orgId = newOrgId();
		await pendingPurchase(orgId, 20_000);
		const [purchase] = await transactions.readHistory({ orgId, limit: 1 });
		if (purchase === undefined) throw new Error("the purchase should be recorded");

		await transactions.settle(purchase.id);

		expect(await transactions.readBalance(orgId)).toMatchObject({
			balance: 20_000,
			available: 20_000,
		});
	});
});

describe("Transactions.readBalances", () => {
	it("works out each organisation's credit, in the order asked, zero for one with none", async () => {
		const applied = await application();
		const other = newOrgId();
		const none = newOrgId();
		await grant(applied.orgId, egp(500));
		await grant(other, egp(10));
		const analysis = await hold(applied, "analysis");
		if (analysis === null) throw new Error("the stage should be held");
		await transactions.settle(analysis.id);
		await hold(applied, "screening");
		await pendingPurchase(applied.orgId, 10_000);

		expect(await transactions.readBalances([none, applied.orgId, other])).toEqual([
			{ orgId: none, balance: 0, held: 0, available: 0 },
			// 50,000 - 2,000 settled; 6,000 held; the pending purchase counts for nothing yet.
			{ orgId: applied.orgId, balance: 48_000, held: 6_000, available: 42_000 },
			{ orgId: other, balance: 1_000, held: 0, available: 1_000 },
		]);
	});

	/** 150 organisations' ids, one parameter each, would be more than a statement binds on D1 (100). */
	it("works out more organisations' credit than one statement binds, in the order asked", async () => {
		const applied = await application();
		await grant(applied.orgId, egp(500));
		const others = times(149, () => newOrgId());

		const balances = await transactions.readBalances([...others, applied.orgId]);

		expect(balances).toHaveLength(150);
		expect(balances.at(-1)).toEqual({
			orgId: applied.orgId,
			balance: 50_000,
			held: 0,
			available: 50_000,
		});
	});

	it("works out nothing for no organisation", async () => {
		expect(await transactions.readBalances([])).toEqual([]);
	});
});

describe("Transactions.readHistory", () => {
	it("gives the organisation's latest transactions, the newest first, up to the limit", async () => {
		const orgId = newOrgId();
		const first = await grant(orgId, egp(1));
		const second = await grant(orgId, egp(2));
		const third = await grant(orgId, egp(3));
		await grant(newOrgId(), egp(4));

		expect(await transactions.readHistory({ orgId, limit: 10 })).toEqual([third, second, first]);
		expect(await transactions.readHistory({ orgId, limit: 2 })).toEqual([third, second]);
	});

	it("refuses a limit that is not a positive whole number", async () => {
		const orgId = newOrgId();
		await expect(transactions.readHistory({ orgId, limit: 0 })).rejects.toThrow();
		await expect(transactions.readHistory({ orgId, limit: 1.5 })).rejects.toThrow();
	});
});

describe("Transactions.readPage", () => {
	it("pages the organisation's transactions, the latest first, each once", async () => {
		const orgId = newOrgId();
		/** Each grant a second after the one before, so the latest is the last given. */
		const now = vi.spyOn(Date, "now");
		for (const [at, amount] of [egp(1), egp(2), egp(3)].entries()) {
			now.mockReturnValue(1_700_000_000_000 + at * 1000);
			await grant(orgId, amount);
		}
		now.mockRestore();

		const first = await transactions.readPage({ orgId, limit: 2, after: null });
		const second = await transactions.readPage({ orgId, limit: 2, after: first.next });

		expect(first.items.map(({ amount }) => amount)).toEqual([300, 200]);
		expect(second).toMatchObject({ items: [{ amount: 100 }], next: null });
		expect(await transactions.readPage({ orgId: newOrgId(), limit: 2, after: null })).toEqual({
			items: [],
			next: null,
		});
	});
});

describe("Transactions.readApplicationCharges", () => {
	it("gives the application's charges, the oldest first, whatever became of them", async () => {
		const applied = await application();
		await grant(applied.orgId, egp(500));
		const analysis = await hold(applied, "analysis");
		const interview = await hold(applied, "screening");
		if (analysis === null || interview === null) throw new Error("the stages should be held");
		await transactions.settle(analysis.id);
		await transactions.cancel(interview.id);
		await hold(await sameJob(applied), "analysis");

		expect(await transactions.readApplicationCharges(applied.applicationId)).toMatchObject([
			{ id: analysis.id, stage: "analysis", status: "settled" },
			{ id: interview.id, stage: "screening", status: "cancelled" },
		]);
	});

	it("gives nothing for an application with no charge, and refuses an id no uuid", async () => {
		expect(await transactions.readApplicationCharges(UNKNOWN_APPLICATION)).toEqual([]);
		await expect(transactions.readApplicationCharges(JSON.parse('"nope"'))).rejects.toThrow();
	});
});

describe("Transactions.readUsage", () => {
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
		await grant(orgId, egp(1_000));
		const from = Date.now();
		await spend("screening", frontend);
		await spend("analysis", frontend, colleague);
		await spend("analysis", backend);
		// Held, never settled: nothing spent yet.
		await hold(backend, "screening");
		// Cancelled: nothing spent.
		const cancelled = await hold(colleague, "screening");
		if (cancelled === null) throw new Error("the stage should be held");
		await transactions.cancel(cancelled.id);

		expect(await transactions.readUsage({ orgId, from, to: Date.now() + 1 })).toEqual([
			{
				jobId: backend.jobId,
				role: "Backend Engineer",
				stage: "analysis",
				candidates: 1,
				spent: 2_000,
			},
			{
				jobId: frontend.jobId,
				role: "Frontend Engineer",
				stage: "analysis",
				candidates: 2,
				spent: 4_000,
			},
			{
				jobId: frontend.jobId,
				role: "Frontend Engineer",
				stage: "screening",
				candidates: 1,
				spent: 6_000,
			},
		]);
	});

	it("counts a charge from the moment it was settled, up to but not including `to`", async () => {
		const applied = await application();
		await grant(applied.orgId, egp(100));
		await spend("analysis", applied);
		const [charge] = await transactions.readHistory({ orgId: applied.orgId, limit: 1 });
		if (charge === undefined || charge.resolvedAt === null)
			throw new Error("the charge should be settled");
		const settledAt = charge.resolvedAt;

		const within = await transactions.readUsage({
			orgId: applied.orgId,
			from: settledAt,
			to: settledAt + 1,
		});
		const before = await transactions.readUsage({ orgId: applied.orgId, from: 0, to: settledAt });

		expect(within).toHaveLength(1);
		expect(before).toEqual([]);
	});

	it("keeps a deleted job's spending, unlinked, after every job still there", async () => {
		const orgId = newOrgId();
		const kept = await application(orgId);
		const deleted = await application(orgId);
		await grant(orgId, egp(100));
		const from = Date.now();
		await spend("analysis", deleted, kept);

		await db.deleteFrom("applications").where("id", "=", deleted.applicationId).execute();
		await db.deleteFrom("jobs").where("id", "=", deleted.jobId).execute();

		expect(await transactions.readUsage({ orgId, from, to: Date.now() + 1 })).toEqual([
			expect.objectContaining({ jobId: kept.jobId, candidates: 1 }),
			{ jobId: null, role: null, stage: "analysis", candidates: 1, spent: 2_000 },
		]);
		expect(await transactions.readBalance(orgId)).toMatchObject({ balance: 6_000 });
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
