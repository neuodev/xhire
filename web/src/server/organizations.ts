"use server";

import { auth, clerkClient } from "@clerk/nextjs/server";
import { asOrgId, asUserId, type OrgId, orNull, type UserId } from "@xhire/common";

import { isCandidate } from "@/auth/candidate";
import { firstOrganization } from "@/auth/recruiter";
import { type OrganizationMetadata, OrganizationSchema } from "@/components/organizations/schema";

/**
 * The onboarding recruiter's server actions. Every export of a "use server" file is a public
 * endpoint the browser can call, so each re-checks who is calling, and nothing else is
 * exported from here.
 */

/**
 * Creates the recruiter's company as a Clerk organization, with them as its admin, from what
 * they told us at onboarding, and returns its id. Making it their active organization is left
 * to the browser (Clerk's setActive), since only the browser holds their session.
 *
 * A recruiter who already belongs to an organization gets that one back instead, so a double
 * submit, or a second tab, never makes two. The form checks the values before sending them,
 * so values that do not check out here came from elsewhere, and are an error. The website is
 * saved as null when left empty: { website: "", size: "11-50" } saves
 * { website: null, size: "11-50" }.
 */
export async function createOrganization(form: unknown): Promise<OrgId> {
	const userId = await requireOnboarding();
	const values = OrganizationSchema.parse(form);
	if (values.size === null) throw new Error("OrganizationSchema let an empty size through");

	const existing = await firstOrganization(userId);
	if (existing !== null) return existing;

	const metadata: OrganizationMetadata = { website: orNull(values.website), size: values.size };
	const clerk = await clerkClient();
	const organization = await clerk.organizations.createOrganization({
		name: values.name,
		createdBy: userId,
		publicMetadata: metadata,
	});
	const orgId = asOrgId(organization.id);
	if (orgId === null) throw new Error(`Unexpected Clerk organization ID: ${organization.id}`);
	return orgId;
}

/**
 * The signed-in user setting up their company: a recruiter, never a candidate, whose account
 * has no organization by design.
 */
async function requireOnboarding(): Promise<UserId> {
	const { userId } = await auth.protect();
	if (await isCandidate()) throw new Error("A candidate cannot create an organization");
	const user = asUserId(userId);
	if (user === null) throw new Error(`Unexpected Clerk user ID: ${userId}`);
	return user;
}
