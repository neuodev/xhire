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
 *   a session in none (left, or removed)    → moved into the first company they joined
 */
async function requireMember(): Promise<{ userId: UserId; member: SignedInMember }> {
	const signedIn = await requireRecruiterAccount();
	if (signedIn.user.firstName === null) redirect(await routeToOnboarding());
	if (signedIn.member === null) return enterFirstCompany(signedIn);
	return { userId: signedIn.user.id, member: signedIn.member };
}

/**
 * A safety net for a session in no company it can work in: moves it into the first company the
 * user joined, and the page goes on in it, in the same request; onboarding for a user in none. It
 * never redirects back to the page asked for, which loops in a client navigation. Signing in, a
 * reset and leaving or being removed (models/members.ts) all keep the session in a company already.
 */
async function enterFirstCompany(
	signedIn: SignedIn,
): Promise<{ userId: UserId; member: SignedInMember }> {
	const firstCompany = (await models.members.listForUser(signedIn.user.id)).at(0);
	if (firstCompany === undefined) redirect(await routeToOnboarding());
	await models.sessions.setOrg({
		id: signedIn.session.id,
		userId: signedIn.user.id,
		orgId: firstCompany.orgId,
	});
	const member = {
		orgId: firstCompany.orgId,
		role: firstCompany.role,
		earlyAccess: firstCompany.earlyAccess,
	};
	return { userId: signedIn.user.id, member };
}

/** Onboarding, then on to the page asked for: /r/billing → /r/onboarding?redirectUrl=%2Fr%2Fbilling */
async function routeToOnboarding(): Promise<string> {
	return routeBack("rOnboarding", await readRequestedPage());
}
