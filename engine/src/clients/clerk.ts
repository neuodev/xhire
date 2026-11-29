/**
 * Clerk's Backend API, for what only Clerk keeps: people's names and emails, and organisations'
 * names. The agent shows a recruiter their applicants by name, and finds them by name, as the
 * applicants' page does; the application workflow emails candidates about a company's job.
 */
import { type OrgId, orNull, type UserId, UserIdSchema } from "@xhire/common";
import { chunk } from "remeda";
import { z } from "zod";

import { failure } from "@/clients/failure";
import { config } from "@/config";

/** Ids per request: they go in the URL, so 100 keeps it short, as web's readPeople. */
const CLERK_LIMIT = 100;

/** The accounts a name search reads per request: Clerk's limit for one, as web's searchPeople. */
const SEARCH_PAGE = 500;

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

/** See UserSchema. */
type User = z.infer<typeof UserSchema>;

/**
 * A user as a search reads them: their id alone, the rest of what Clerk sends dropped, as in
 * UserSchema.
 */
const FoundSchema = z.object({ id: UserIdSchema });

/**
 * The people with these ids, by id, read CLERK_LIMIT at a time, all at once. A deleted account is
 * missing from the map.
 *
 *   readPeople(["user_1"]) → Map { "user_1" → { name: "Galal Ahmed", email: "galal@example.com" } }
 *   230 ids → 3 requests, of 100, 100 and 30;  no ids → no request, an empty map
 */
export async function readPeople(userIds: readonly UserId[]): Promise<Map<UserId, Person>> {
	const pages = await Promise.all(chunk(userIds, CLERK_LIMIT).map(listUsers));
	return new Map(pages.flat().map((user) => [user.id, personOf(user)]));
}

/**
 * Every account whose name or email holds `query`, as Clerk searches them: names live in Clerk, so
 * a search of applicants by name starts here, as web's searchPeople does. Clerk answers a page at
 * a time, so it is read to the end, or a common name's applicants past the first page would go
 * unfound:
 *
 *   searchPeople("galal") → ["user_1", "user_7"];  no account matches → []
 *   "Mohamed", 1,200 accounts → 3 requests, of 500, 500 and 200 → 1,200 ids
 */
export async function searchPeople(query: string): Promise<UserId[]> {
	return await searchFrom(query, 0);
}

/**
 * The accounts matching `query` from the `offset`-th on (0, 500, 1,000…), a page of SEARCH_PAGE
 * at a time; a page short of full is the last: 200 of 500 → no more to read.
 */
async function searchFrom(query: string, offset: number): Promise<UserId[]> {
	const search = new URLSearchParams({
		query,
		limit: String(SEARCH_PAGE),
		offset: String(offset),
	});
	const found = z.array(FoundSchema).parse(await get(`users?${search}`));
	const ids = found.map((user) => user.id);
	if (found.length < SEARCH_PAGE) return ids;
	return [...ids, ...(await searchFrom(query, offset + SEARCH_PAGE))];
}

/**
 * One request for up to CLERK_LIMIT users, each id its own `user_id` parameter:
 *   ["user_1", "user_2"] → users?limit=100&user_id=user_1&user_id=user_2
 */
async function listUsers(userIds: readonly UserId[]): Promise<User[]> {
	const query = new URLSearchParams([
		["limit", String(CLERK_LIMIT)],
		...userIds.map((id): [string, string] => ["user_id", id]),
	]);
	return z.array(UserSchema).parse(await get(`users?${query}`));
}

/** The organisation's name, e.g. for a candidate's email about its job. */
export async function readOrganizationName(orgId: OrgId): Promise<string> {
	return z.object({ name: z.string() }).parse(await get(`organizations/${orgId}`)).name;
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
 * How we reach the person with this id; null for a deleted account. A blank first name is none.
 *
 *   readContact("user_1") → { firstName: "Galal", email: "galal@xhire.net" }
 *   first_name " " → { firstName: null, … }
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

/**
 * A user's name, their first and last joined, and their primary email:
 *   "Galal", "Ahmed" → "Galal Ahmed";  "Galal", null → "Galal";  null, null → null
 */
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
