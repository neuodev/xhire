import "server-only";

import type { UserId } from "@xhire/common";
import { fullName, type User } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";

import { protect } from "@/auth/session";
import type { Person } from "@/components/applicants/person";
import { photoUrl } from "@/users/photo";

/**
 * People as our pages show them, from D1's users: an applicant to a recruiter, a vault entry's
 * author, a post's authors to its editor.
 */

/**
 * The users with these ids, by id; a deleted account is missing from the map:
 *   readPeople(["3f9a…"]) → Map { "3f9a…" → { name: "Omar Nabil", email: "omar@xhire.net", imageUrl: "/photos/3f9a…/8c2e….jpg" } }
 */
export async function readPeople(userIds: readonly UserId[]): Promise<Map<UserId, Person>> {
	const users = await models.users.byIds(userIds);
	return new Map(users.map((user) => [user.id, personOf(user)]));
}

/**
 * Who is signed in, as their sidebar's account shows them; signed out, they go to sign-in
 * (protect). Read with their session (auth's per-request cache), so it costs no query of its own.
 */
export async function readAccount(): Promise<Person> {
	return personOf((await protect()).user);
}

/**
 * A user as a Person: their full name (null with none), their email, and where their photo is
 * read (null with none).
 *   { firstName: "Galal", lastName: null, photo: null, … } → { name: "Galal", imageUrl: null, … }
 */
export function personOf(user: User): Person {
	const imageUrl = user.photo === null ? null : photoUrl(user.photo);
	return { name: fullName(user), email: user.email, imageUrl };
}
