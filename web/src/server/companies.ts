import "server-only";

import type { OrgId } from "@xhire/common";
import type { Member, OrganizationSummary, Page } from "@xhire/db/schemas";
import { type Balance, models, type Transaction } from "@xhire/db/worker";

/**
 * The companies on the platform, as /admin reads them, ours among them, each with its credit from
 * our ledger. The caller has checked they are in management (requireManagement).
 */

/** Companies per page of /admin's list. */
const COMPANIES_PER_PAGE = 20;

/** Transactions per page of a company's list of them. */
const TRANSACTIONS_PER_PAGE = 20;

/** Members per page of a company's list of them, about two screens of its 36px rows. */
const MEMBERS_PER_PAGE = 50;

/** A page of the company's members, the earliest to join first; the first page with `after` null. */
export async function listMembers({
	orgId,
	after,
}: {
	/** The company whose members are listed. */
	orgId: OrgId;
	/** Where the page starts, the cursor the page before gave; null for the first. */
	after: string | null;
}): Promise<Page<Member>> {
	return models.members.listForOrg({ orgId, limit: MEMBERS_PER_PAGE, after });
}

/** A company in /admin's list, with its credit. */
export type CompanyRow = OrganizationSummary & { balance: Balance };

/** A page of the list, and where the next one starts, to send back as it is; null after the last. */
export type CompanyPage = { companies: CompanyRow[]; next: string | null };

/**
 * A page of the companies, the newest first, whose name holds every word of `query` (all when
 * empty), each with its credit; the first page with `after` null.
 */
export async function listCompanies({
	query,
	after,
}: {
	query: string;
	after: string | null;
}): Promise<CompanyPage> {
	const page = await models.organizations.list({ query, limit: COMPANIES_PER_PAGE, after });
	/** The credit of the page's companies, in the page's order, from our ledger. */
	const balances = await models.transactions.readBalances(page.items.map((company) => company.id));
	/** Each company with its credit; the ledger answers every id it is asked for. */
	const companies = page.items.map((company, index) => {
		const balance = balances.at(index);
		if (balance === undefined) throw new Error(`No balance for ${company.id}`);
		return { ...company, balance };
	});
	return { companies, next: page.next };
}

/** The company's credit, from our ledger. */
export async function readCredit(orgId: OrgId): Promise<Balance> {
	return models.transactions.readBalance(orgId);
}

/** A page of the company's transactions, the latest first: the first with `after` null. */
export async function listTransactions({
	orgId,
	after,
}: {
	orgId: OrgId;
	after: string | null;
}): Promise<Page<Transaction>> {
	return models.transactions.readPage({ orgId, limit: TRANSACTIONS_PER_PAGE, after });
}
