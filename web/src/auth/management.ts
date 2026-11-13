import { orNull, type UserId } from "@xhire/common";
import type { User } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { notFound } from "next/navigation";
import { cache } from "react";

import { protect, readViewer } from "@/auth/session";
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
	const signedIn = await protect();

	/** Someone not on our staff gets the 404 any unknown page gets. */
	if (signedIn.user.type !== "staff") notFound();
	return signedIn.user.id;
}

/**
 * Whether whoever reads the page is staff, for a page that offers them more (a blog post's Edit,
 * the recruiter sidebar's way to /admin). Read with their session, so it asks D1 nothing more; D1
 * failing hides the extra and keeps the page.
 *   staff → true;  signed out, anyone else, or D1 down → false
 */
export async function readerInManagement(): Promise<boolean> {
	const signedIn = await readViewer();
	return signedIn?.user.type === "staff";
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
