import { auth, currentUser } from "@clerk/nextjs/server";
import { ApplicationIdSchema, asUserId, route, type UserId } from "@xhire/common";
import type { ApplicationView, OnboardedCandidate } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { notFound, redirect } from "next/navigation";

import { roleOf } from "@/auth/metadata";

/**
 * Candidates never belong to an organization; recruiters are told apart by theirs. A candidate's
 * account carries its role in Clerk's metadata (CANDIDATE_METADATA).
 */
export type Candidate = { userId: UserId };

/** A candidate who finished onboarding, and their profile. */
export type OnboardedAccount = Candidate & { profile: OnboardedCandidate };

/**
 * Whether the signed-in user is a candidate. The role is read from Clerk's user rather than the
 * session, whose token does not carry the account's metadata; that costs a call to Clerk.
 */
export async function isCandidate(): Promise<boolean> {
	const user = await currentUser();
	if (user === null) return false;
	return roleOf(user.unsafeMetadata) === "candidate";
}

/**
 * The signed-in candidate's account, profile or not: for onboarding, where the profile is made.
 * Signed-out users go to sign-in; a recruiter goes to their jobs, or to onboarding before they
 * have an organization.
 */
export async function requireCandidateAccount(): Promise<Candidate> {
	const { userId, orgId } = await auth.protect();
	if (orgId) redirect(route("rJobs"));
	if (!(await isCandidate())) redirect(route("rOnboarding"));

	return { userId: asUserId(userId) };
}

/**
 * Who is reading a page anyone can open, a job say: null for a signed-out visitor, who stays;
 * anyone signed in is checked as requireCandidateAccount() checks them.
 */
export async function readCandidateAccount(): Promise<Candidate | null> {
	const { userId } = await auth();
	if (userId === null) return null;
	return requireCandidateAccount();
}

/**
 * Who is reading a page anyone can open that a candidate needs their profile for: null for a
 * signed-out visitor, who stays; anyone signed in is checked as requireCandidate() checks them.
 */
export async function readCandidate(): Promise<OnboardedAccount | null> {
	const { userId } = await auth();
	if (userId === null) return null;
	return requireCandidate();
}

/**
 * The signed-in candidate, for the candidate's pages and actions: as requireCandidateAccount(),
 * with their profile, every required field of it there, so nothing here handles one missing. A
 * candidate who has not finished onboarding goes back to it.
 */
export async function requireCandidate(): Promise<OnboardedAccount> {
	const account = await requireCandidateAccount();
	const profile = await models.candidates.getOnboarded(account.userId);
	if (profile === null) redirect(route("cOnboarding"));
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
