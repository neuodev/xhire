import { auth, currentUser } from "@clerk/nextjs/server";
import { asUserId, route, type UserId } from "@xhire/common";
import { models } from "@xhire/db";
import { redirect } from "next/navigation";
import { z } from "zod";

// What a candidate's Clerk account carries from the moment it exists. The candidate sign-up
// hands it to Clerk, which creates the user with it in the same step, so no candidate account is
// ever without its role. Candidates never belong to an organization; recruiters are told apart
// by theirs.
export const CANDIDATE_METADATA = { role: "candidate" } as const;

const CandidateMetadataSchema = z.strictObject({ role: z.literal(CANDIDATE_METADATA.role) });

export type Candidate = { userId: UserId };

// Whether the signed-in user is a candidate. The role is read from Clerk's user rather than the
// session, whose token does not carry the account's metadata; that costs a call to Clerk.
export async function isCandidate(): Promise<boolean> {
	const user = await currentUser();
	if (user === null) return false;
	return CandidateMetadataSchema.safeParse(user.unsafeMetadata).success;
}

// The signed-in candidate's account, profile or not: for onboarding, where the profile is made.
// Signed-out users go to sign-in; a recruiter goes to their jobs, or to onboarding before they
// have an organization.
export async function requireCandidateAccount(): Promise<Candidate> {
	const { userId, orgId } = await auth.protect();
	if (orgId) redirect(route("rJobs"));
	if (!(await isCandidate())) redirect(route("onboarding"));

	const user = asUserId(userId);
	if (user === null) throw new Error(`Unexpected Clerk user ID: ${userId}`);
	return { userId: user };
}

// The signed-in candidate, for the candidate's pages and actions: as requireCandidateAccount(),
// and a candidate who has not made their profile yet goes to make it first.
export async function requireCandidate(): Promise<Candidate> {
	const candidate = await requireCandidateAccount();
	if ((await models.candidates.get(candidate.userId)) === null) redirect(route("cOnboarding"));
	return candidate;
}
