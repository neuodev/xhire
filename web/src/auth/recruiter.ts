import { auth } from "@clerk/nextjs/server";
import { asOrgId, asUserId, type OrgId, route, type UserId } from "@xhire/common";
import { redirect } from "next/navigation";

export type Recruiter = { userId: UserId; orgId: OrgId };

// The signed-in recruiter and their active organization, for dashboard pages and actions.
// Signed-out users go to sign-in; users without an active organization (candidates, or a
// recruiter who has not created or joined one yet) go to onboarding.
export async function requireRecruiter(): Promise<Recruiter> {
	const { userId, orgId } = await auth.protect();
	if (!orgId) redirect(route("onboarding"));

	const user = asUserId(userId);
	if (user === null) throw new Error(`Unexpected Clerk user ID: ${userId}`);
	const org = asOrgId(orgId);
	if (org === null) throw new Error(`Unexpected Clerk organization ID: ${orgId}`);

	return { userId: user, orgId: org };
}
