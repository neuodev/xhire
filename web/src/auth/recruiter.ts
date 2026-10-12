import { auth, clerkClient } from "@clerk/nextjs/server";
import { asOrgId, asUserId, type OrgId, route, type UserId } from "@xhire/common";
import { redirect } from "next/navigation";

import { hasEarlyAccess } from "@/auth/access";
import { isCandidate } from "@/auth/candidate";

export type Recruiter = { userId: UserId; orgId: OrgId };

/**
 * The signed-in recruiter and their active organization, for the recruiter's pages and
 * actions. On top of requireMember's checks, until launch every recruiter without early access
 * goes to the coming-soon page (see auth/access.ts): the platform is closed to them until then.
 */
export async function requireRecruiter(): Promise<Recruiter> {
	const recruiter = await requireMember();
	if (!(await hasEarlyAccess(recruiter.userId))) redirect(route("comingSoon"));
	return recruiter;
}

/**
 * The signed-in recruiter and their active organization, early access or not: for the coming-soon
 * page, which is where a recruiter waits once their company is set up. Signed-out users go to
 * sign-in. A user without an active organization is either a candidate, who goes to their own
 * side (signing in lands every user on the recruiter's jobs first), or a recruiter who has not
 * set up their company yet, who goes to onboarding.
 */
export async function requireMember(): Promise<Recruiter> {
	const { userId, orgId } = await auth.protect();
	if (!orgId) redirect(await withoutOrganization());

	const user = asUserId(userId);
	if (user === null) throw new Error(`Unexpected Clerk user ID: ${userId}`);
	const org = asOrgId(orgId);
	if (org === null) throw new Error(`Unexpected Clerk organization ID: ${orgId}`);

	return { userId: user, orgId: org };
}

/**
 * The first organization the user belongs to, active or not, or null when they belong to
 * none: a recruiter mid-onboarding has none; one invited to a company, or who set theirs up in
 * another browser, has one without it being active in this session.
 */
export async function firstOrganization(userId: UserId): Promise<OrgId | null> {
	const clerk = await clerkClient();
	const { data } = await clerk.users.getOrganizationMembershipList({ userId, limit: 1 });
	const membership = data.at(0);
	if (membership === undefined) return null;
	return asOrgId(membership.organization.id);
}

/** Where a signed-in user without an active organization belongs. */
async function withoutOrganization(): Promise<string> {
	if (await isCandidate()) return route("cJobs");
	return route("onboarding");
}
