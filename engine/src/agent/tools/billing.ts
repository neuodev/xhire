import { toEgp } from "@xhire/common";
import { models } from "@xhire/db/node";
import { z } from "zod";

import { tool } from "@/agent/tools/tool";

/**
 * The agent's billing tool: what the billing page shows, the organisation's credit, what it
 * spent lately per job and stage, and its latest transactions. Read-only: credit is bought or
 * granted outside the dashboard.
 */

/** The days the spending covers, as the billing page's. */
const USAGE_DAYS = 30;

/** A day, in ms. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** The most transactions get-billing returns, the latest first. */
const HISTORY_LIMIT = 20;

export const getBilling = tool({
	name: "get-billing",
	description: `Read the company's credit, in EGP: its balance, what is held for candidates in progress, and what is available; what it spent in the last ${USAGE_DAYS} days per job and stage, with how many candidates; and its latest ${HISTORY_LIMIT} transactions.`,
	input: z.strictObject({}),
	async run({ session }) {
		const now = Date.now();
		const [balance, usage, history] = await Promise.all([
			models.transactions.balance(session.orgId),
			models.transactions.usage({ orgId: session.orgId, from: now - USAGE_DAYS * DAY_MS, to: now }),
			models.transactions.history({ orgId: session.orgId, limit: HISTORY_LIMIT }),
		]);
		return {
			balance: toEgp(balance.balance),
			held: toEgp(balance.held),
			available: toEgp(balance.available),
			spent: usage.map((row) => ({
				jobId: row.jobId,
				role: row.role,
				stage: row.stage,
				candidates: row.candidates,
				egp: toEgp(row.spent),
			})),
			transactions: history.map((transaction) => ({
				kind: transaction.kind,
				status: transaction.status,
				egp: toEgp(transaction.amount),
				stage: transaction.stage,
				jobId: transaction.jobId,
				at: new Date(transaction.createdAt).toISOString(),
			})),
		};
	},
});
