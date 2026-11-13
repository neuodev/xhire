import { clerkClient } from "@clerk/nextjs/server";
import { asOrgId, type OrgId, route, type UserId } from "@xhire/common";
import { redirect } from "next/navigation";

import { hasEarlyAccess } from "@/auth/access";
import { routeBack } from "@/auth/back";
import { isCandidate } from "@/auth/candidate";
import { protect, readRequestedPage } from "@/auth/session";

export type Recruiter = { userId: UserId; orgId: OrgId };

/**
 * The signed-in recruiter and their active organization, for the recruiter's pages and
 * actions. On top of requireMember's checks, until launch every recruiter without early access
 * goes to the waitlist (see auth/access.ts): the platform is closed to them until then.
 */
export async function requireRecruiter(): Promise<Recruiter> {
	const recruiter = await requireMember();
	if (!(await hasEarlyAccess(recruiter.userId))) redirect(route("waitlist"));
	return recruiter;
}

/**
 * The signed-in recruiter and their active organization, early access or not. Signed-out users
 * go to sign-in. A user without an active organization is either a candidate, who goes to their
 * own side (signing in lands every user on the recruiter's jobs first), or a recruiter who has
 * not set up their company yet, who goes to onboarding.
 */
async function requireMember(): Promise<Recruiter> {
	const signedIn = await protect();
	const orgId = signedIn.session.orgId;
	if (orgId === null) redirect(await withoutOrganization());
	return { userId: signedIn.user.id, orgId };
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

/**
 * Where a signed-in user without an active organization belongs: a candidate on their jobs; a
 * recruiter in onboarding, then on to the page they asked for:
 *   /r/billing → /r/onboarding?redirectUrl=%2Fr%2Fbilling
 */
async function withoutOrganization(): Promise<string> {
	if (await isCandidate()) return route("cJobs");
	return routeBack("rOnboarding", await readRequestedPage());
}
