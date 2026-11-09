import "server-only";

import type { OrgId } from "@xhire/common";
import { type Balance, models, type StageUsage, type Transaction } from "@xhire/db/worker";

/** How far back the usage on the billing page reaches, in days. */
export const USAGE_DAYS = 30;

/** Milliseconds in a day. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** How many of the latest transactions the billing page lists. */
const HISTORY_LIMIT = 50;

/** What the billing page shows: the organisation's credit, its usage, and its transactions. */
export type Billing = { balance: Balance; usage: StageUsage[]; history: Transaction[] };

/**
 * The organisation's credit, what it spent per job and stage over the last USAGE_DAYS days up to
 * `now`, and its latest transactions, newest first. The caller has checked the recruiter.
 *
 *   now 2026-10-17 12:00 → usage from 2026-09-17 12:00 up to now
 */
export async function readBilling(orgId: OrgId, now: number): Promise<Billing> {
	const [balance, usage, history] = await Promise.all([
		models.transactions.readBalance(orgId),
		readRecentUsage(orgId, now),
		models.transactions.readHistory({ orgId, limit: HISTORY_LIMIT }),
	]);
	return { balance, usage, history };
}

/**
 * What the organisation spent per job and stage over the last USAGE_DAYS days up to `now`, `now`
 * included:
 *   now 2026-10-17 12:00 → from 2026-09-17 12:00 up to now
 */
export async function readRecentUsage(orgId: OrgId, now: number): Promise<StageUsage[]> {
	return models.transactions.readUsage({ orgId, from: now - USAGE_DAYS * DAY_MS, to: now + 1 });
}
