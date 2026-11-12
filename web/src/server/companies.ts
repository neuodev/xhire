import "server-only";

import { clerkClient, type Organization, type OrganizationMembership } from "@clerk/nextjs/server";
import { asOrgId, asUserId, type OrgId, safe, type UserId } from "@xhire/common";
import type { Page } from "@xhire/db/schemas";
import { type Balance, models, type Transaction } from "@xhire/db/worker";

/**
 * The companies on the platform, as /admin reads them: their Clerk organizations, ours among
 * them, with each one's credit from our ledger. The caller has checked they are in management
 * (requireManagement).
 */

/** Companies per page of /admin's list. */
export const COMPANIES_PER_PAGE = 20;

/** Members per page of a company's list of them. */
const MEMBERS_PER_PAGE = 20;

/** Transactions per page of a company's list of them. */
const TRANSACTIONS_PER_PAGE = 20;

/** A company in /admin's list. */
export type CompanyRow = {
	id: OrgId;
	name: string;
	members: number;
	createdAt: number;
	balance: Balance;
};

/** A page of the list. */
export type CompanyPage = {
	/** The page's companies. */
	companies: CompanyRow[];
	/** Where the next page starts, to send back as it is; null after the last. */
	next: string | null;
	/** How many companies the search finds across every page. */
	total: number;
};

/** Someone in a company, as Clerk knows them; null where their account has none. */
export type Member = {
	userId: UserId;
	name: string | null;
	email: string | null;
	role: string;
};

/** A page of a company's members. */
export type MemberPage = {
	/** The page's members. */
	members: Member[];
	/** Where the next page starts, to send back as it is; null after the last. */
	next: string | null;
};

/** One company, as its pages' navbar names it. */
export type Company = {
	/** The company. */
	id: OrgId;
	/** Its name. */
	name: string;
};

/**
 * A page of the companies, newest first, whose name or slug holds `query` (all when empty),
 * each with its credit, starting `from` companies in. Clerk pages its organizations by offset alone,
 * so `next` carries one, to be sent back as it is:
 *
 *   { query: "", from: 0 },  45 found  → companies 1 to 20,  next "20"
 *   { query: "", from: 40 }, 45 found  → companies 41 to 45, next null
 */
export async function listCompanies({
	query,
	from,
}: {
	query: string;
	from: number;
}): Promise<CompanyPage> {
	const clerk = await clerkClient();
	const { data, totalCount } = await clerk.organizations.getOrganizationList({
		query,
		includeMembersCount: true,
		limit: COMPANIES_PER_PAGE,
		offset: from,
	});
	/** The credit of the page's companies, in the page's order, from our ledger. */
	const ids = data.map((organization) => companyId(organization.id));
	const balances = await models.transactions.readBalances(ids);
	/** Each company with its credit; the ledger answers every id it is asked for. */
	const companies = data.map((organization, index) => {
		const balance = balances.at(index);
		if (balance === undefined) throw new Error(`No balance for ${organization.id}`);
		return {
			id: companyId(organization.id),
			name: organization.name,
			members: membersOf(organization),
			createdAt: organization.createdAt,
			balance,
		};
	});
	/** How far this page reaches: from 20 with 20 read → 40, so the next page starts there. */
	const reached = from + data.length;
	return {
		companies,
		next: reached < totalCount ? String(reached) : null,
		total: totalCount,
	};
}

/** The company; null when no company has the id. */
export async function readCompany(orgId: OrgId): Promise<Company | null> {
	const organization = await findCompany(orgId);
	if (organization === null) return null;
	return { id: orgId, name: organization.name };
}

/** The company's credit, from our ledger. */
export async function readCredit(orgId: OrgId): Promise<Balance> {
	return models.transactions.readBalance(orgId);
}

/**
 * A page of the company's members, starting `from` members in. Clerk pages memberships by offset
 * alone, so `next` carries one, to be sent back as it is:
 *   { from: 0 },  25 members → members 1 to 20,  next "20"
 *   { from: 20 }, 25 members → members 21 to 25, next null
 */
export async function listMembers({
	orgId,
	from,
}: {
	orgId: OrgId;
	from: number;
}): Promise<MemberPage> {
	const clerk = await clerkClient();
	const memberships = await clerk.organizations.getOrganizationMembershipList({
		organizationId: orgId,
		limit: MEMBERS_PER_PAGE,
		offset: from,
	});
	/** How far this page reaches: from 20 with 5 read → 25, so nothing is left of 25. */
	const reached = from + memberships.data.length;
	return {
		members: memberships.data.map(toMember).filter((member) => member !== null),
		next: reached < memberships.totalCount ? String(reached) : null,
	};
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

/** Whether a company, a Clerk organization, has the id. */
export async function isCompany(orgId: OrgId): Promise<boolean> {
	return (await findCompany(orgId)) !== null;
}

/** The company's Clerk organization; null when there is none. */
async function findCompany(orgId: OrgId): Promise<Organization | null> {
	const clerk = await clerkClient();
	// Clerk answers an unknown id with a 404, thrown.
	const found = await safe(clerk.organizations.getOrganization({ organizationId: orgId }));
	if (found.errored()) return null;
	return found.unwrap();
}

/** A membership's person; null for one whose user Clerk no longer shares (deleted). */
function toMember({ publicUserData, role }: OrganizationMembership): Member | null {
	if (publicUserData === null || publicUserData === undefined) return null;
	return {
		userId: asUserId(publicUserData.userId),
		name: fullName(publicUserData.firstName, publicUserData.lastName),
		email: publicUserData.identifier,
		role,
	};
}

/** How many members the organization has, which Clerk counts when asked (includeMembersCount). */
function membersOf(organization: Organization): number {
	if (organization.membersCount === undefined || organization.membersCount === null)
		throw new Error(`Clerk did not count ${organization.id}'s members`);
	return organization.membersCount;
}

/**
 * The first and last name, as far as the account has them:
 *   ("Galal", "Ahmed") → "Galal Ahmed"   ("Galal", null) → "Galal"   (null, null) → null
 */
function fullName(first: string | null, last: string | null): string | null {
	const parts = [first, last].filter((part) => part !== null && part !== "");
	if (parts.length === 0) return null;
	return parts.join(" ");
}

/** A Clerk organization's id as ours; Clerk only ever gives well-formed ones. */
function companyId(id: string): OrgId {
	return asOrgId(id);
}
