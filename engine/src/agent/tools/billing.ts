import { type Egp, egp } from "@xhire/common";
import { models } from "@xhire/db/node";
import { z } from "zod";

import { AfterInput } from "@/agent/tools/pages";
import { tool } from "@/agent/tools/tool";

/**
 * The agent's billing tools: what the billing page shows, the organisation's credit and what it
 * spent lately per job and stage (get-billing), and its transactions a page at a time
 * (list-transactions). Read-only: credit is bought or granted outside the dashboard.
 */

/** The days the spending covers, as the billing page's. */
const USAGE_DAYS = 30;

/** A day, in ms. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** How many transactions a page of list-transactions holds. */
const TRANSACTIONS_PAGE = 20;

/** An amount in pounds, as the model reads it: 1,250 piastres → 12.5. */
function toPounds(amount: Egp): number {
	return egp.of(amount).toNumber();
}

/** get-billing: the company's credit, and what it spent lately per job and stage. */
export const getBilling = tool({
	name: "get-billing",
	description: `Read the company's credit, in EGP: its balance, what is held for candidates in progress, and what is available; and what it spent in the last ${USAGE_DAYS} days per job and stage, with how many candidates. list-transactions reads the movements one by one.`,
	input: z.strictObject({}),
	async run({ session }) {
		const now = Date.now();
		const [balance, usage] = await Promise.all([
			models.transactions.readBalance(session.orgId),
			models.transactions.readUsage({
				orgId: session.orgId,
				from: now - USAGE_DAYS * DAY_MS,
				to: now,
			}),
		]);
		const output = {
			balance: toPounds(balance.balance),
			held: toPounds(balance.held),
			available: toPounds(balance.available),
			spent: usage.map((row) => ({
				jobId: row.jobId,
				role: row.role,
				stage: row.stage,
				candidates: row.candidates,
				egp: toPounds(row.spent),
			})),
		};
		return { output };
	},
});

/** list-transactions: a page of the company's credit movements, the latest first. */
export const listTransactions = tool({
	name: "list-transactions",
	description: `List the company's credit movements, the latest first, a page of ${TRANSACTIONS_PAGE} at most: each its kind (purchase, grant, charge), status, amount in EGP, stage and job; and the cursor of the next page, null after the last.`,
	input: z.strictObject({ after: AfterInput }),
	async run({ session }, { after }) {
		const page = await models.transactions.readPage({
			orgId: session.orgId,
			limit: TRANSACTIONS_PAGE,
			after: after ?? null,
		});
		const transactions = page.items.map((transaction) => ({
			kind: transaction.kind,
			status: transaction.status,
			egp: toPounds(transaction.amount),
			stage: transaction.stage,
			jobId: transaction.jobId,
			at: new Date(transaction.createdAt).toISOString(),
		}));
		return { output: { transactions, next: page.next } };
	},
});
