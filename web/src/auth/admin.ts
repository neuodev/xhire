import { auth, clerkClient } from "@clerk/nextjs/server";
import { asUserId, type OrgId, OrgIdSchema, orNull, type UserId } from "@xhire/common";
import { notFound } from "next/navigation";
import { cache } from "react";

import type { Person } from "@/components/applicants/person";

/**
 * Our own team: the members of one Clerk organization, named by ADMIN_ORG_ID, who run the
 * platform from /admin (each company's credit, for now). We add someone by inviting them to
 * that organization in Clerk's dashboard, and remove them by removing them from it.
 *
 * It is also a company like any other: we hire on Xhire through it, so its members use the
 * recruiter's side as every recruiter does, and /admin lists it with the rest.
 */

/** Our admin organization's id, from ADMIN_ORG_ID; throws when it is missing or malformed. */
function adminOrgId(): OrgId {
	const parsed = OrgIdSchema.safeParse(process.env.ADMIN_ORG_ID);
	if (!parsed.success) throw new Error("ADMIN_ORG_ID must be set to our admin organization's id");
	return parsed.data;
}

/**
 * The signed-in member of our admin organization, for /admin's pages and actions: a member
 * whatever organization is active in their session, so an admin who also recruits for a company
 * need not switch. Signed-out users go to sign-in; anyone else gets a 404, so /admin does not
 * show it exists. One call to Clerk per request: the session's token does not list the user's
 * organizations.
 */
export async function requireAdmin(): Promise<UserId> {
	const { userId } = await auth.protect();
	const user = asUserId(userId);
	if (user === null) throw new Error(`Unexpected Clerk user ID: ${userId}`);
	if (!(await isAdmin(user))) notFound();
	return user;
}

/**
 * Whether the user is a member of our admin organization: for /admin's guard, and for the
 * recruiter's sidebar, which shows our admins the way to /admin.
 */
export async function isAdmin(userId: UserId): Promise<boolean> {
	return (await readAdmins()).has(userId);
}

/**
 * The most members Clerk lists in one call, its own limit: our team is far smaller, so one call
 * lists every admin.
 */
const MAX_ADMINS = 500;

/**
 * Every member of our admin organization, by user id, with their name and email: one call to
 * Clerk per request, however many checks and names a page needs (React's cache), so the vault
 * names who changed what without asking again.
 */
export const readAdmins = cache(async (): Promise<Map<string, Person>> => {
	const clerk = await clerkClient();
	const { data } = await clerk.organizations.getOrganizationMembershipList({
		organizationId: adminOrgId(),
		limit: MAX_ADMINS,
	});
	return new Map(
		data.flatMap(({ publicUserData: user }) => {
			if (user === null || user === undefined) return [];
			const person: Person = {
				name: orNull([user.firstName, user.lastName].filter((part) => part !== null).join(" ")),
				email: user.identifier,
				imageUrl: user.imageUrl,
			};
			return [[user.userId, person]];
		}),
	);
});
