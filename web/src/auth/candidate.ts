import { ApplicationIdSchema, route, type UserId } from "@xhire/common";
import type { ApplicationView, OnboardedCandidate } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { notFound, redirect } from "next/navigation";

import { routeBack } from "@/auth/back";
import { auth, protect, readRequestedPage } from "@/auth/session";

/** Candidates never belong to an organization; their type says so (users.type). */
export type Candidate = { userId: UserId };

/** A candidate who finished onboarding, and their profile. */
export type OnboardedAccount = Candidate & { profile: OnboardedCandidate };

/** Whether the signed-in user is a candidate, read with their session; false for anyone signed out. */
export async function isCandidate(): Promise<boolean> {
	const signedIn = await auth();
	return signedIn?.user.type === "candidate";
}

/**
 * The signed-in candidate's account, profile or not: for onboarding, where the profile is made.
 * Signed-out users go to sign-in; a recruiter goes to their jobs, or to onboarding before they
 * have an organization.
 */
export async function requireCandidateAccount(): Promise<Candidate> {
	const signedIn = await protect();
	if (signedIn.session.orgId !== null) redirect(route("rJobs"));
	if (signedIn.user.type !== "candidate") redirect(route("rOnboarding"));

	return { userId: signedIn.user.id };
}

/**
 * Who is reading a page anyone can open, a job say: null for a signed-out visitor, who stays;
 * anyone signed in is checked as requireCandidateAccount() checks them.
 */
export async function readCandidateAccount(): Promise<Candidate | null> {
	const signedIn = await auth();
	if (signedIn === null) return null;
	return requireCandidateAccount();
}

/**
 * Who is reading a page anyone can open that a candidate needs their profile for: null for a
 * signed-out visitor, who stays; anyone signed in is checked as requireCandidate() checks them.
 */
export async function readCandidate(): Promise<OnboardedAccount | null> {
	const signedIn = await auth();
	if (signedIn === null) return null;
	return requireCandidate();
}

/**
 * The signed-in candidate, for the candidate's pages and actions: as requireCandidateAccount(),
 * with their profile, every required field of it there, so nothing here handles one missing. A
 * candidate who has not finished onboarding goes back to it, then on to the page they asked for:
 *   /c/applications → /c/onboarding?redirectUrl=%2Fc%2Fapplications
 */
export async function requireCandidate(): Promise<OnboardedAccount> {
	const account = await requireCandidateAccount();
	const profile = await models.candidates.getOnboarded(account.userId);
	if (profile === null) redirect(routeBack("cOnboarding", await readRequestedPage()));
	return { userId: account.userId, profile };
}

/** The signed-in candidate, with their application `id`; anyone else gets a 404. */
export async function requireApplication(
	id: string,
): Promise<Candidate & { application: ApplicationView }> {
	const candidate = await requireCandidate();
	const applicationId = ApplicationIdSchema.safeParse(id);
	if (!applicationId.success) notFound();
	const application = await models.applications.view(candidate.userId, applicationId.data);
	if (application === null) notFound();
	return { ...candidate, application };
}
