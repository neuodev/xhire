import { auth } from "@clerk/nextjs/server";
import { asOrgId, asUserId, type OrgId, route, type UserId } from "@xhire/common";
import { redirect } from "next/navigation";

import { isCandidate } from "@/auth/candidate";

export type Recruiter = { userId: UserId; orgId: OrgId };

// The signed-in recruiter and their active organization, for the recruiter's pages and
// actions. Signed-out users go to sign-in. A user without an active organization is either a
// candidate, who goes to their own side (signing in lands every user on the recruiter's jobs
// first), or a recruiter who has not created or joined one yet, who goes to onboarding.
export async function requireRecruiter(): Promise<Recruiter> {
	const { userId, orgId } = await auth.protect();
	if (!orgId) redirect(await withoutOrganization());

	const user = asUserId(userId);
	if (user === null) throw new Error(`Unexpected Clerk user ID: ${userId}`);
	const org = asOrgId(orgId);
	if (org === null) throw new Error(`Unexpected Clerk organization ID: ${orgId}`);

	return { userId: user, orgId: org };
}

// Where a signed-in user without an active organization belongs.
async function withoutOrganization(): Promise<string> {
	if (await isCandidate()) return route("cJobs");
	return route("onboarding");
}
