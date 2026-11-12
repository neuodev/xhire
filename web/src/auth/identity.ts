import { clerkClient } from "@clerk/nextjs/server";
import type { UserId } from "@xhire/common";

/**
 * Who a candidate is, as their Clerk account holds it: their first and last name, which our
 * profile forms ask for and save here rather than in our database (see
 * migrations/0009_candidate_identity.sql). Their photo they change on their profile page straight
 * through Clerk (see components/candidates/photo.tsx). Their phone is in our database: Clerk keeps
 * phones only for signing in, verified by SMS, which refuses Egyptian numbers (see
 * migrations/0010_candidate_phone.sql).
 */

export type Identity = {
	/** Null while the account has none: Clerk's sign-up does not ask for them. */
	firstName: string | null;
	lastName: string | null;
};

/** The candidate's name from their Clerk account. */
export async function readIdentity(userId: UserId): Promise<Identity> {
	const user = await (await clerkClient()).users.getUser(userId);
	return { firstName: user.firstName, lastName: user.lastName };
}

/**
 * Saves the candidate's name to their Clerk account: both parts, as onboarding does, or one, as
 * the profile page saves each field on its own ({ firstName: "Galal" } keeps the last name).
 */
export async function saveName(
	userId: UserId,
	name: { firstName: string } | { lastName: string } | { firstName: string; lastName: string },
): Promise<null> {
	await (await clerkClient()).users.updateUser(userId, name);
	return null;
}
