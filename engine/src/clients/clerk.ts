import { type OrgId, orNull, type UserId, UserIdSchema } from "@xhire/common";
import { z } from "zod";

import { failure } from "@/clients/failure";
import { config } from "@/config";

/**
 * Clerk's Backend API, for what only Clerk keeps: people's names and emails, and organisations'
 * names. The agent shows a recruiter their applicants by name, as the applicants' page does, and
 * the application workflow emails candidates about a company's job.
 */

/** Ids per request: they go in the URL, so 100 keeps it short, as web's readPeople. */
const CLERK_LIMIT = 100;

/** How long Clerk may take to answer, in ms. */
const TIMEOUT_MS = 10_000;

/** A person as the agent names them; null where Clerk has nothing. */
export type Person = { name: string | null; email: string | null };

/**
 * A user as Clerk's API returns them, read for the fields we use. Clerk sends many more, which
 * change as it adds features, so the rest are dropped rather than refused.
 */
const UserSchema = z.object({
	id: UserIdSchema,
	first_name: z.string().nullable(),
	last_name: z.string().nullable(),
	primary_email_address_id: z.string().nullable(),
	email_addresses: z.array(z.object({ id: z.string(), email_address: z.string() })),
	image_url: z.string().nullable().default(null),
});

type User = z.infer<typeof UserSchema>;

/**
 * The people with these ids, by id. A deleted account is missing from the map.
 *
 *   readPeople(["user_1"]) → Map { "user_1" → { name: "Galal Ahmed", email: "galal@example.com" } }
 */
export async function readPeople(userIds: readonly UserId[]): Promise<Map<UserId, Person>> {
	const batches = Array.from({ length: Math.ceil(userIds.length / CLERK_LIMIT) }, (_, index) =>
		userIds.slice(index * CLERK_LIMIT, (index + 1) * CLERK_LIMIT),
	);
	const pages = await Promise.all(batches.map(listUsers));
	return new Map(pages.flat().map((user) => [user.id, personOf(user)]));
}

/** One request for up to CLERK_LIMIT users. */
async function listUsers(userIds: readonly UserId[]): Promise<User[]> {
	const query = new URLSearchParams({ limit: String(CLERK_LIMIT) });
	for (const id of userIds) query.append("user_id", id);
	return z.array(UserSchema).parse(await get(`users?${query}`));
}

/** The organisation's name, e.g. for a candidate's email about its job. */
export async function readOrganizationName(orgId: OrgId): Promise<string> {
	const { name } = z.object({ name: z.string() }).parse(await get(`organizations/${orgId}`));
	return name;
}

/** Clerk's answer to a GET on its Backend API, e.g. `users?…`; a refusal fails as failure.ts says. */
async function get(path: string): Promise<unknown> {
	const response = await fetch(`https://api.clerk.com/v1/${path}`, {
		headers: { authorization: `Bearer ${config.clerk().secretKey}` },
		signal: AbortSignal.timeout(TIMEOUT_MS),
	});
	if (!response.ok)
		throw failure({
			service: "Clerk",
			type: "ClerkRequestRejected",
			status: response.status,
			detail: await response.text(),
		});
	return response.json();
}

/** How we reach a person: their first name and primary email; null where Clerk has none. */
export type Contact = { firstName: string | null; email: string | null };

/**
 * How we reach the person with this id; null for a deleted account.
 *
 *   readContact("user_1") → { firstName: "Galal", email: "galal@xhire.net" }
 */
export async function readContact(userId: UserId): Promise<Contact | null> {
	const [user] = await listUsers([userId]);
	if (user === undefined) return null;
	const firstName = user.first_name === null ? null : orNull(user.first_name);
	return { firstName, email: primaryEmail(user) };
}

/** The person's name and photo, as the call's tile shows them; null for none, or a deleted account. */
export async function readProfile(
	userId: UserId,
): Promise<{ name: string | null; imageUrl: string | null }> {
	const [user] = await listUsers([userId]);
	if (user === undefined) return { name: null, imageUrl: null };
	return { name: personOf(user).name, imageUrl: user.image_url };
}

/** A user's name, their first and last joined, and their primary email. */
function personOf(user: User): Person {
	const name = [user.first_name, user.last_name].filter((part) => part !== null).join(" ");
	return { name: orNull(name), email: primaryEmail(user) };
}

/** A user's primary email; null when they have none. */
function primaryEmail(user: User): string | null {
	const primary = user.email_addresses.find(
		(address) => address.id === user.primary_email_address_id,
	);
	return primary === undefined ? null : primary.email_address;
}
