import { auth, clerkClient } from "@clerk/nextjs/server";
import { asUserId, type OrgId, OrgIdSchema, orNull, safeAsync, type UserId } from "@xhire/common";
import { notFound } from "next/navigation";
import { cache } from "react";

import type { Person } from "@/components/applicants/person";

/**
 * The management organization: our own team, as one Clerk organization, named by ADMIN_ORG_ID.
 * Its members run the platform from /admin (each company's credit, the vault, the blog) and edit
 * the blog's posts from their pages. Being in it is all that counts: any member, whatever their
 * role in it (Clerk's org:admin or org:member), is in management. We add someone by inviting them
 * to that organization in Clerk's dashboard, and remove them by removing them from it.
 *
 * It is also a company like any other: we hire on Xhire through it, so its members use the
 * recruiter's side as every recruiter does, and /admin lists it with the rest.
 */

/** The management organization's id, from ADMIN_ORG_ID; throws when it is missing or malformed. */
function managementOrgId(): OrgId {
	const parsed = OrgIdSchema.safeParse(process.env.ADMIN_ORG_ID);
	if (!parsed.success) throw new Error("ADMIN_ORG_ID must be set to the management org's id");
	return parsed.data;
}

/**
 * The signed-in member of the management organization, for /admin's pages and actions: a member
 * whatever organization is active in their session, so one who also recruits for a company need
 * not switch. Signed-out users go to sign-in; anyone else gets a 404, so /admin does not show it
 * exists. One call to Clerk per request: the session's token does not list the user's
 * organizations.
 */
export async function requireManagement(): Promise<UserId> {
	const { userId } = await auth.protect();
	const user = asUserId(userId);
	if (user === null) throw new Error(`Unexpected Clerk user ID: ${userId}`);
	if (!(await inManagement(user))) notFound();
	return user;
}

/**
 * Whether the user is a member of the management organization, in any role: for /admin's guard,
 * and for the recruiter's sidebar, which shows management the way to /admin.
 */
export async function inManagement(userId: UserId): Promise<boolean> {
	return (await readManagement()).has(userId);
}

/**
 * Whether whoever reads the page is in management, for a public page that offers them more (a
 * blog post's Edit). Signed out is false without asking Clerk; not knowing (ADMIN_ORG_ID unset,
 * Clerk failing) is false too, so the page still renders for everyone.
 */
export async function readerInManagement(): Promise<boolean> {
	const { userId } = await auth();
	if (userId === null) return false;
	const user = asUserId(userId);
	if (user === null) return false;
	const member = await safeAsync(() => inManagement(user));
	if (member.errored()) return false;
	return member.unwrap();
}

/**
 * The most members Clerk lists in one call, its own limit: our team is far smaller, so one call
 * lists everyone in management.
 */
const MAX_MEMBERS = 500;

/**
 * Every member of the management organization, by user id, with their name and email: one call
 * to Clerk per request, however many checks and names a page needs (React's cache), so the vault
 * names who changed what without asking again.
 */
export const readManagement = cache(async (): Promise<Map<string, Person>> => {
	const clerk = await clerkClient();
	const { data } = await clerk.organizations.getOrganizationMembershipList({
		organizationId: managementOrgId(),
		limit: MAX_MEMBERS,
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
