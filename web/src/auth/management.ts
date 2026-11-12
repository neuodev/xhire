import { orNull, safe, type UserId } from "@xhire/common";
import type { User } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { notFound } from "next/navigation";
import { cache } from "react";

import { auth, protect } from "@/auth/session";
import { assetUrl } from "@/blog/posts";
import type { Person } from "@/components/applicants/person";

/**
 * Management: our staff, the users of type "staff" (users.type), set by hand in D1. They run the
 * platform from /admin (each company's credit, the vault, the blog) and edit the blog's posts from
 * their pages. In an organization, they also use the recruiter's side as every recruiter does.
 */

/**
 * The signed-in member of management, for /admin's pages and actions. Signed-out users go to
 * sign-in; anyone else gets a 404, so /admin does not show it exists.
 *   a member → their user id;  signed out → sign-in;  anyone else → 404
 */
export async function requireManagement(): Promise<UserId> {
	/** Who is signed in, sending anyone signed out to sign-in first. */
	const { userId } = await protect();

	/** Someone outside management gets the 404 any unknown page gets. */
	const member = await models.users.isStaff(userId);
	if (!member) notFound();
	return userId;
}

/**
 * Whether whoever reads the page is in management, for a public page that offers them more (a
 * blog post's Edit). Signed out is false without asking D1; a failure to tell is false too, so the
 * page still renders for everyone.
 *   a member → true;  signed out, anyone else, or D1 down → false
 */
export async function readerInManagement(): Promise<boolean> {
	/** Who reads the page; nobody signed in is not in management, and D1 is not asked. */
	const session = await auth();
	if (session === null) return false;

	/** Whether they are a member, a failure to tell counting as not. */
	const member = await safe(models.users.isStaff(session.userId));
	if (member.errored()) return false;
	return member.unwrap();
}

/**
 * Every member of management, by user id, with their name, email and photo: read once per request
 * however many names a page needs (React's cache), so the vault names who changed what without
 * asking again.
 *   → Map { "3f9a…" → { name: "Galal Qassas", email: "galal@xhire.net", imageUrl: null } }
 */
export const readManagement = cache(async (): Promise<Map<UserId, Person>> => {
	const members = await models.users.listStaff();
	return new Map(members.map((member) => [member.id, personOf(member)]));
});

/**
 * A member as a Person: their first and last names joined (null with neither), and their photo's
 * address (null with none).
 *   { firstName: "Galal", lastName: null, photo: null } → name "Galal", imageUrl null
 */
function personOf(user: User): Person {
	const name = [user.firstName, user.lastName].filter((part) => part !== null).join(" ");
	const imageUrl = user.photo === null ? null : assetUrl(user.photo);
	return { name: orNull(name), email: user.email, imageUrl };
}
