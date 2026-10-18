import { orNull, type UserId } from "@xhire/common";
import { z } from "zod";

import { failure } from "@/clients/failure";
import { config } from "@/config";

/**
 * Clerk's Backend API, for what only Clerk keeps about people: their names and emails. The
 * agent shows a recruiter their applicants by name, as the applicants' page does.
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
	id: z.string(),
	first_name: z.string().nullable(),
	last_name: z.string().nullable(),
	primary_email_address_id: z.string().nullable(),
	email_addresses: z.array(z.object({ id: z.string(), email_address: z.string() })),
});

type User = z.infer<typeof UserSchema>;

/**
 * The people with these ids, by id. A deleted account is missing from the map.
 *
 *   readPeople(["user_1"]) → Map { "user_1" → { name: "Sara Ahmed", email: "sara@example.com" } }
 */
export async function readPeople(userIds: readonly UserId[]): Promise<Map<string, Person>> {
	const batches = Array.from({ length: Math.ceil(userIds.length / CLERK_LIMIT) }, (_, index) =>
		userIds.slice(index * CLERK_LIMIT, (index + 1) * CLERK_LIMIT),
	);
	const pages = await Promise.all(batches.map(listUsers));
	return new Map(pages.flat().map((user) => [user.id, personOf(user)]));
}

/** One request for up to CLERK_LIMIT users. */
async function listUsers(userIds: readonly string[]): Promise<User[]> {
	const query = new URLSearchParams({ limit: String(CLERK_LIMIT) });
	for (const id of userIds) query.append("user_id", id);
	const response = await fetch(`https://api.clerk.com/v1/users?${query}`, {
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
	return z.array(UserSchema).parse(await response.json());
}

/** A user's name, their first and last joined, and their primary email. */
function personOf(user: User): Person {
	const name = [user.first_name, user.last_name].filter((part) => part !== null).join(" ");
	const primary = user.email_addresses.find(
		(address) => address.id === user.primary_email_address_id,
	);
	return { name: orNull(name), email: primary === undefined ? null : primary.email_address };
}
