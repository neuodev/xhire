import {
	type ApplicationId,
	ApplicationIdSchema,
	type Egp,
	egp,
	newTransactionId,
	type OrgId,
	PRICE_BY_STAGE,
	STAGES,
	type Stage,
	type TransactionId,
	TransactionIdSchema,
} from "@xhire/common";
import { sql } from "kysely";
import { z } from "zod";

import { cutPage, decodeCursor } from "@/cursor";
import { among, db, rowid } from "@/db";
import { takesCandidates } from "@/models/budgets";
import { CursorSchema, type Page } from "@/schemas/page";
import {
	type Balance,
	BalanceSchema,
	type Grant,
	GrantSchema,
	HoldSchema,
	type StageUsage,
	StageUsageSchema,
	type Transaction,
	TransactionSchema,
} from "@/schemas/transactions";

/** Where a page of transactions ends, as its cursor keeps it (see Transactions.readPage). */
const TransactionCursorSchema = z.strictObject({
	createdAt: z.number().int(),
	id: TransactionIdSchema,
});

/**
 * The credit ledger (transactions): each organisation's credit, given, held, spent and freed,
 * one row per movement, and its balance worked out from those rows (see
 * migrations/0016_transactions.sql).
 *
 * A candidate's stage is paid for in two steps, so candidates entering a stage together cannot
 * spend the same credit twice:
 *
 *   const charge = await transactions.hold({ id, applicationId, stage: "analysis" });
 *   if (charge === null) …            // not enough credit: wait for more
 *   … the stage's work …
 *   await transactions.settle(charge.id);   // done: the credit is spent
 *   await transactions.cancel(charge.id);   // or failed: the credit is freed
 */
export class Transactions {
	/** Records free credit one of our admins gives an organisation, settled at once. */
	async grant(grant: Grant): Promise<Transaction> {
		const { orgId, actorId, amount, note } = GrantSchema.parse(grant);
		const now = Date.now();
		const transaction = TransactionSchema.parse({
			id: newTransactionId(),
			orgId,
			kind: "grant",
			source: "admin",
			status: "settled",
			amount,
			gateway: null,
			gatewayReference: null,
			actorId,
			note,
			jobId: null,
			applicationId: null,
			stage: null,
			createdAt: now,
			resolvedAt: now,
		});
		await db.insertInto("transactions").values(transaction).execute();
		return transaction;
	}

	/**
	 * Sets aside the stage's price (PRICE_BY_STAGE) from the credit of the organisation whose job
	 * the application is to, as a pending charge, and gives the charge. One statement checks the
	 * credit and takes it, so candidates entering together cannot spend the same credit twice:
	 *
	 *   available 1,000 piastres, two candidates enter candidate analysis (800 each)
	 *   → the first is held (available 200), the second gets null
	 *
	 * Null when the organisation's available credit falls short of the price, the job has charged
	 * as many candidates for the stage as its budget allows (see Budgets), or the application does
	 * not exist. Holding again, as a retry does, takes nothing more and gives the charge
	 * already made for the application's stage, pending or settled, whatever `id` it is given.
	 * Once that charge is cancelled, the stage can be held again.
	 *
	 * `id` is the caller's, made once and passed again on every retry (the engine's workflow
	 * makes it), so a hold that was made but whose answer was lost is found, not made again.
	 */
	async hold({
		id,
		applicationId,
		stage,
	}: {
		id: TransactionId;
		applicationId: ApplicationId;
		stage: Stage;
	}): Promise<Transaction | null> {
		const stagePrice = PRICE_BY_STAGE[stage];
		const take = egp.zero.minus(stagePrice).units;
		const charge = HoldSchema.parse({ id, applicationId, stage, amount: take });
		const price = stagePrice.units;
		await db
			.insertInto("transactions")
			.columns([
				"id",
				"orgId",
				"kind",
				"source",
				"status",
				"amount",
				"jobId",
				"applicationId",
				"stage",
				"createdAt",
			])
			.expression(
				db
					.selectFrom("applications")
					.innerJoin("jobs", "jobs.id", "applications.jobId")
					.select((eb) => [
						eb.val(charge.id).as("id"),
						"jobs.orgId",
						eb.val<Transaction["kind"]>("charge").as("kind"),
						eb.val<Transaction["source"]>("system").as("source"),
						eb.val<Transaction["status"]>("pending").as("status"),
						eb.val(charge.amount).as("amount"),
						"jobs.id as jobId",
						"applications.id as applicationId",
						eb.val(charge.stage).as("stage"),
						eb.val(Date.now()).as("createdAt"),
					])
					.where("applications.id", "=", charge.applicationId)
					.where((eb) => takesCandidates(eb, charge.stage))
					.where((eb) =>
						eb(
							eb
								.selectFrom("transactions as ledger")
								.select((ledger) =>
									ledger.fn
										.coalesce(ledger.fn.sum<number>("ledger.amount"), ledger.lit(0))
										.as("available"),
								)
								.whereRef("ledger.orgId", "=", "jobs.orgId")
								.where((ledger) =>
									ledger.or([
										ledger("ledger.status", "=", "settled"),
										ledger.and([
											ledger("ledger.status", "=", "pending"),
											ledger("ledger.kind", "=", "charge"),
										]),
									]),
								),
							">=",
							price,
						),
					),
			)
			// Either the id is taken (a retry) or the stage is charged already (the unique
			// transactions_charge index): both leave the charge already made.
			.onConflict((conflict) => conflict.doNothing())
			.execute();
		const row = await db
			.selectFrom("transactions")
			.selectAll()
			.where("applicationId", "=", charge.applicationId)
			.where("stage", "=", charge.stage)
			.where("kind", "=", "charge")
			.where("status", "!=", "cancelled")
			.executeTakeFirst();
		if (row === undefined) return null;
		return TransactionSchema.parse(row);
	}

	/**
	 * Settles a pending transaction: a held charge is spent, a pending purchase credited.
	 * Settling one that is no longer pending (settled or cancelled already) changes nothing, so
	 * a retry is safe.
	 */
	async settle(id: TransactionId): Promise<void> {
		await this.resolve(id, "settled");
	}

	/**
	 * Cancels a pending transaction: a held charge frees its credit, a pending purchase never
	 * arrives. Cancelling one that is no longer pending changes nothing, so a retry is safe.
	 */
	async cancel(id: TransactionId): Promise<void> {
		await this.resolve(id, "cancelled");
	}

	/** An organisation's credit, worked out from its ledger (see balances). */
	async readBalance(orgId: OrgId): Promise<Balance> {
		return balanceOf(orgId, await sums([orgId]));
	}

	/**
	 * Each organisation's credit, in the order asked:
	 *
	 *   +50,000 granted, -800 settled, -6,000 pending, +10,000 purchase pending
	 *   → balance 49,200 (50,000 - 800), held 6,000, available 43,200 (49,200 - 6,000);
	 *     the pending purchase counts for nothing until it is settled
	 */
	async readBalances(orgIds: readonly OrgId[]): Promise<Balance[]> {
		if (orgIds.length === 0) return [];
		const rows = await sums(orgIds);
		return orgIds.map((orgId) => balanceOf(orgId, rows));
	}

	/** An organisation's latest transactions, the newest first, at most `limit` of them. */
	async readHistory({ orgId, limit }: { orgId: OrgId; limit: number }): Promise<Transaction[]> {
		const rows = await db
			.selectFrom("transactions")
			.selectAll()
			.where("orgId", "=", orgId)
			.orderBy("createdAt", "desc")
			.orderBy(rowid, "desc")
			.limit(z.number().int().positive().parse(limit))
			.execute();
		return rows.map((row) => TransactionSchema.parse(row));
	}

	/**
	 * A page of the organization's transactions, the latest first (ties by id), up to `limit`: the
	 * first with `after` null, then each after the cursor the one before it gave (schemas/page.ts).
	 * The cursor is the last transaction's (createdAt, id):
	 *   last of the page at (900, "b") → next: createdAt < 900, or createdAt = 900 and id > "b"
	 */
	async readPage({
		orgId,
		limit,
		after,
	}: {
		orgId: OrgId;
		limit: number;
		after: string | null;
	}): Promise<Page<Transaction>> {
		const from =
			after === null ? null : decodeCursor(TransactionCursorSchema, CursorSchema.parse(after));
		const rows = await db
			.selectFrom("transactions")
			.selectAll()
			.where("orgId", "=", orgId)
			/**
			 * After the cursor's transaction in the page's order (latest first, then by id): those
			 * made before it, or at the same moment with a later id.
			 *   cursor (900, "b") → (850, "a") yes; (900, "c") yes; (900, "a") no; (950, "z") no
			 */
			.$call((query) => {
				if (from === null) return query;
				return query.where((eb) =>
					eb.or([
						eb("createdAt", "<", from.createdAt),
						eb.and([eb("createdAt", "=", from.createdAt), eb("id", ">", from.id)]),
					]),
				);
			})
			.orderBy("createdAt", "desc")
			.orderBy("id")
			.limit(limit + 1)
			.execute();
		return cutPage({
			rows: rows.map((row) => TransactionSchema.parse(row)),
			limit,
			readKeys: ({ createdAt, id }) => ({ createdAt, id }),
		});
	}

	/** The stage's charge for the application while it is still to settle or cancel; null otherwise. */
	async readPendingCharge({
		applicationId,
		stage,
	}: {
		applicationId: ApplicationId;
		stage: Stage;
	}): Promise<Transaction | null> {
		const row = await db
			.selectFrom("transactions")
			.selectAll()
			.where("applicationId", "=", ApplicationIdSchema.parse(applicationId))
			.where("stage", "=", stage)
			.where("kind", "=", "charge")
			.where("status", "=", "pending")
			.executeTakeFirst();
		if (row === undefined) return null;
		return TransactionSchema.parse(row);
	}

	/** The charges for an application's stages, whatever became of them, the oldest first. */
	async readApplicationCharges(applicationId: ApplicationId): Promise<Transaction[]> {
		const rows = await db
			.selectFrom("transactions")
			.selectAll()
			.where("applicationId", "=", ApplicationIdSchema.parse(applicationId))
			.orderBy("createdAt")
			.orderBy(rowid)
			.execute();
		return rows.map((row) => TransactionSchema.parse(row));
	}

	/**
	 * What an organisation spent from `from` (inclusive) to `to` (exclusive), both in
	 * milliseconds, per job and stage: its charges settled in that time. Pending and cancelled
	 * charges spent nothing, so they are left out. In order of the job's role, then the job (two
	 * jobs can share a role), then the stage's place in the hiring order; deleted jobs, with no
	 * role left, come last.
	 *
	 *   150 candidates analysed and 45 given the screening interview for "Frontend Engineer"
	 *   → { role: "Frontend Engineer", stage: "analysis", candidates: 150, spent: 120,000 }
	 *     { role: "Frontend Engineer", stage: "screening", candidates: 45, spent: 270,000 }
	 */
	async readUsage({
		orgId,
		from,
		to,
	}: {
		orgId: OrgId;
		from: number;
		to: number;
	}): Promise<StageUsage[]> {
		const rows = await db
			.selectFrom("transactions")
			.leftJoin("jobs", "jobs.id", "transactions.jobId")
			.select((eb) => [
				"transactions.jobId",
				"jobs.role",
				"transactions.stage",
				eb.fn.countAll<number>().as("candidates"),
				// A charge's amount is negative; what was spent is the same, positive.
				eb.fn.sum<number>(eb.neg(eb.ref("transactions.amount"))).as("spent"),
			])
			.where("transactions.orgId", "=", orgId)
			.where("transactions.kind", "=", "charge")
			.where("transactions.status", "=", "settled")
			.where("transactions.resolvedAt", ">=", from)
			.where("transactions.resolvedAt", "<", to)
			.groupBy(["transactions.jobId", "transactions.stage"])
			.orderBy((eb) => eb("jobs.role", "is", null))
			.orderBy("jobs.role")
			.orderBy("transactions.jobId")
			.orderBy(STAGE_POSITION)
			.execute();
		return rows.map((row) => StageUsageSchema.parse(row));
	}

	/** Moves a pending transaction to `status`; one no longer pending is left as it was. */
	private async resolve(id: TransactionId, status: Exclude<Transaction["status"], "pending">) {
		await db
			.updateTable("transactions")
			.set({ status, resolvedAt: Date.now() })
			.where("id", "=", TransactionIdSchema.parse(id))
			.where("status", "=", "pending")
			.execute();
	}
}

/**
 * A charge's stage by its place in the hiring order (STAGES), for ordering by it:
 *   case stage when 'analysis' then 0 when 'screening' then 1 … end
 */
const STAGE_POSITION = sql<number>`case ${sql.ref("transactions.stage")} ${sql.join(
	STAGES.map((stage, position) => sql`when ${stage} then ${position}`),
	sql` `,
)} end`;

/**
 * What each organisation's ledger adds up to, one row per organisation that has transactions:
 * its settled amounts, and what its pending charges hold. The ids bind as one value (among), so
 * the admin's 150 companies ask in one query.
 */
function sums(orgIds: readonly OrgId[]) {
	return db
		.selectFrom("transactions")
		.select((eb) => [
			"orgId",
			eb.fn
				.sum<Egp>(eb.case().when("status", "=", "settled").then(eb.ref("amount")).else(0).end())
				.as("settled"),
			eb.fn
				.sum<Egp>(
					eb
						.case()
						.when(eb.and([eb("status", "=", "pending"), eb("kind", "=", "charge")]))
						// A charge's amount is negative; what it holds is the same, positive.
						.then(eb.neg(eb.ref("amount")))
						.else(0)
						.end(),
				)
				.as("held"),
		])
		.where("orgId", "in", among(orgIds))
		.groupBy("orgId")
		.execute();
}

/**
 * The organisation's balance from the ledger's sums. One with no transactions has no row, and
 * no credit: balance, held and available are all 0.
 */
function balanceOf(orgId: OrgId, rows: Awaited<ReturnType<typeof sums>>): Balance {
	const row = rows.find((each) => each.orgId === orgId);
	if (row === undefined) return BalanceSchema.parse({ orgId, balance: 0, held: 0, available: 0 });
	return BalanceSchema.parse({
		orgId,
		balance: row.settled,
		held: row.held,
		available: egp.of(row.settled).minus(egp.of(row.held)).units,
	});
}
