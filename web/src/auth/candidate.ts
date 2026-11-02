import { auth, currentUser } from "@clerk/nextjs/server";
import { asUserId, route, type UserId } from "@xhire/common";
import type { ApplicationView } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";

import { roleOf } from "@/auth/metadata";

/**
 * Candidates never belong to an organization; recruiters are told apart by theirs. A candidate's
 * account carries its role in Clerk's metadata (CANDIDATE_METADATA).
 */
export type Candidate = { userId: UserId };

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
	if (!(await isCandidate())) redirect(route("onboarding"));

	const user = asUserId(userId);
	if (user === null) throw new Error(`Unexpected Clerk user ID: ${userId}`);
	return { userId: user };
}

/**
 * The signed-in candidate, for the candidate's pages and actions: as requireCandidateAccount(),
 * and a candidate who has not made their profile yet goes to make it first.
 */
export async function requireCandidate(): Promise<Candidate> {
	const candidate = await requireCandidateAccount();
	if ((await models.candidates.get(candidate.userId)) === null) redirect(route("cOnboarding"));
	return candidate;
}

/** The signed-in candidate, with their application `id`; anyone else gets a 404. */
export async function requireApplication(
	id: string,
): Promise<Candidate & { application: ApplicationView }> {
	const candidate = await requireCandidate();
	const applicationId = z.uuid().safeParse(id);
	if (!applicationId.success) notFound();
	const application = await models.applications.view(candidate.userId, applicationId.data);
	if (application === null) notFound();
	return { ...candidate, application };
}
