import { type OrgId, route, type UserId } from "@xhire/common";
import type { MemberRole, SignedIn, SignedInMember } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { redirect } from "next/navigation";

import { hasEarlyAccess } from "@/auth/access";
import { routeBack } from "@/auth/back";
import { protect, readRequestedPage } from "@/auth/session";

/** The signed-in recruiter, the company their session works in, and their role in it. */
export type Recruiter = { userId: UserId; orgId: OrgId; role: MemberRole };

/**
 * The signed-in recruiter, for the recruiter's pages and actions. On top of requireMember's checks,
 * until launch a company we have not let in sends them to the waitlist (see auth/access.ts).
 */
export async function requireRecruiter(): Promise<Recruiter> {
	const signedIn = await requireMember();
	if (!hasEarlyAccess(signedIn.member)) redirect(route("waitlist"));
	return { userId: signedIn.userId, orgId: signedIn.member.orgId, role: signedIn.member.role };
}

/**
 * The signed-in recruiter, for actions only an admin of their company takes (its details, its
 * members' roles). The page hides them from a member, so a member's call came from elsewhere, and
 * is an error.
 */
export async function requireAdmin(): Promise<Recruiter> {
	const recruiter = await requireRecruiter();
	if (recruiter.role !== "admin") throw new Error("Only the company's admins can do this");
	return recruiter;
}

/**
 * The signed-in recruiter's account, in a company or not, for onboarding and setting a company up.
 * Signed-out users go to sign-in; a candidate goes to their jobs.
 */
export async function requireRecruiterAccount(): Promise<SignedIn> {
	const signedIn = await protect();
	if (signedIn.user.type === "candidate") redirect(route("cJobs"));
	return signedIn;
}

/**
 * The signed-in recruiter in their session's company, early access or not:
 *   signed out, or a candidate              → as requireRecruiterAccount
 *   no name yet, or in no company           → onboarding, then back
 *   a session in none (left, or removed)    → the first company they joined, then back
 */
async function requireMember(): Promise<{ userId: UserId; member: SignedInMember }> {
	const signedIn = await requireRecruiterAccount();
	if (signedIn.user.firstName === null) redirect(await routeToOnboarding());
	if (signedIn.member === null) return enterFirstCompany(signedIn);
	return { userId: signedIn.user.id, member: signedIn.member };
}

/**
 * Moves the session into the first company the user joined, then reloads the page asked for, which
 * reads it there; onboarding for a user in none. Sign-in starts a session in that company already
 * (auth/signin.ts), so this is for one whose company they left or were removed from.
 */
async function enterFirstCompany(signedIn: SignedIn): Promise<never> {
	const firstCompany = (await models.members.listForUser(signedIn.user.id)).at(0);
	if (firstCompany === undefined) redirect(await routeToOnboarding());
	await models.sessions.setOrg({
		id: signedIn.session.id,
		userId: signedIn.user.id,
		orgId: firstCompany.orgId,
	});
	const requestedPage = await readRequestedPage();
	if (requestedPage === null) redirect(route("rJobs"));
	redirect(requestedPage);
}

/** Onboarding, then on to the page asked for: /r/billing → /r/onboarding?redirectUrl=%2Fr%2Fbilling */
async function routeToOnboarding(): Promise<string> {
	return routeBack("rOnboarding", await readRequestedPage());
}
