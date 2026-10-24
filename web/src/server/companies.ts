import "server-only";

import { clerkClient, type Organization, type OrganizationMembership } from "@clerk/nextjs/server";
import { asOrgId, type OrgId, safeAsync } from "@xhire/common";
import { type Balance, models } from "@xhire/db/worker";

import { type Billing, readBilling } from "@/server/billing";

/**
 * The companies on the platform, as /admin reads them: their Clerk organizations, ours among
 * them, with each one's credit from our ledger. The caller has checked they are in management
 * (requireManagement).
 */

/** Companies per page of /admin's list. */
export const COMPANIES_PER_PAGE = 20;

/** At most how many of a company's members its page lists. */
const MEMBERS_SHOWN = 50;

/** A company in /admin's list. */
export type CompanyRow = {
	id: OrgId;
	name: string;
	members: number;
	createdAt: number;
	balance: Balance;
};

/**
 * A page of the list, its number (from 1), how many pages there are, and how many companies the
 * search finds across them.
 */
export type CompanyPage = { companies: CompanyRow[]; page: number; pages: number; total: number };

/** Someone in a company, as Clerk knows them; null where their account has none. */
export type Member = {
	userId: string;
	name: string | null;
	email: string | null;
	role: string;
};

/** One company's page: who it is, who is in it, and its billing. */
export type Company = {
	id: OrgId;
	name: string;
	createdAt: number;
	members: Member[];
	billing: Billing;
};

/**
 * A page of the companies, newest first, whose name or slug holds `query` (all when empty),
 * each with its credit.
 *
 *   { query: "", page: 2 } → companies 21 to 40
 */
export async function listCompanies({
	query,
	page,
}: {
	query: string;
	page: number;
}): Promise<CompanyPage> {
	const clerk = await clerkClient();
	const { data, totalCount } = await clerk.organizations.getOrganizationList({
		query,
		includeMembersCount: true,
		limit: COMPANIES_PER_PAGE,
		offset: (page - 1) * COMPANIES_PER_PAGE,
	});
	const ids = data.map((organization) => companyId(organization.id));
	const balances = await models.transactions.balances(ids);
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
	return {
		companies,
		page,
		pages: Math.max(1, Math.ceil(totalCount / COMPANIES_PER_PAGE)),
		total: totalCount,
	};
}

/**
 * The company, its members and its billing up to `now`; null when no company has the id.
 */
export async function readCompany(orgId: OrgId, now: number): Promise<Company | null> {
	const organization = await findCompany(orgId);
	if (organization === null) return null;
	const clerk = await clerkClient();
	const [memberships, billing] = await Promise.all([
		clerk.organizations.getOrganizationMembershipList({
			organizationId: orgId,
			limit: MEMBERS_SHOWN,
		}),
		readBilling(orgId, now),
	]);
	const members = memberships.data.map(toMember).filter((member) => member !== null);
	return {
		id: orgId,
		name: organization.name,
		createdAt: organization.createdAt,
		members,
		billing,
	};
}

/** Whether a company, a Clerk organization, has the id. */
export async function isCompany(orgId: OrgId): Promise<boolean> {
	return (await findCompany(orgId)) !== null;
}

/** The company's Clerk organization; null when there is none. */
async function findCompany(orgId: OrgId): Promise<Organization | null> {
	const clerk = await clerkClient();
	// Clerk answers an unknown id with a 404, thrown.
	const found = await safeAsync(() =>
		clerk.organizations.getOrganization({ organizationId: orgId }),
	);
	if (found.errored()) return null;
	return found.unwrap();
}

/** A membership's person; null for one whose user Clerk no longer shares (deleted). */
function toMember({ publicUserData, role }: OrganizationMembership): Member | null {
	if (publicUserData === null || publicUserData === undefined) return null;
	return {
		userId: publicUserData.userId,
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
 *   ("Sara", "Ahmed") → "Sara Ahmed"   ("Sara", null) → "Sara"   (null, null) → null
 */
function fullName(first: string | null, last: string | null): string | null {
	const parts = [first, last].filter((part) => part !== null && part !== "");
	if (parts.length === 0) return null;
	return parts.join(" ");
}

/** A Clerk organization's id as ours; Clerk only ever gives well-formed ones. */
function companyId(id: string): OrgId {
	const orgId = asOrgId(id);
	if (orgId === null) throw new Error(`Unexpected Clerk organization ID: ${id}`);
	return orgId;
}
