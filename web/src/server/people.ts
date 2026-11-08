import "server-only";

import { clerkClient } from "@clerk/nextjs/server";
import { asUserId, orNull, type RetryPolicy, safe, type UserId } from "@xhire/common";

import type { Person } from "@/components/applicants/person";

/**
 * How a request to Clerk is tried again, as a dropped connection or the development instance's rate
 * limit usually clears after a short wait. 3 attempts, waiting 2 s, then 4.
 */
export const CLERK_RETRY: RetryPolicy = {
	maximumAttempts: 3,
	initialInterval: "2s",
	backoffCoefficient: 2,
	maximumInterval: "4s",
};

/** Ids per Clerk call. They go in the URL, so 100 keeps it short. */
const CLERK_LIMIT = 100;

/** The accounts a name search reads per Clerk call: Clerk's limit for one. */
const SEARCH_PAGE = 500;

/** Clerk's client, as clerkClient gives it. */
type Clerk = Awaited<ReturnType<typeof clerkClient>>;

/** The candidates' Clerk accounts by user id. A deleted account is missing. */
export async function readPeople(userIds: readonly UserId[]): Promise<Map<UserId, Person>> {
	const clerk = await clerkClient();

	/** The ids in batches of CLERK_LIMIT: 230 ids → 3 calls, of 100, 100 and 30. */
	const batches = Array.from({ length: Math.ceil(userIds.length / CLERK_LIMIT) }, (_, index) =>
		userIds.slice(index * CLERK_LIMIT, (index + 1) * CLERK_LIMIT),
	);
	const pages = await Promise.all(
		batches.map((ids) =>
			safe(
				() => clerk.users.getUserList({ userId: ids, limit: CLERK_LIMIT }),
				CLERK_RETRY,
			).unwrap(),
		),
	);
	return new Map(
		pages
			.flatMap((page) => page.data)
			.map((user) => [
				asUserId(user.id),
				{
					name: orNull([user.firstName, user.lastName].filter((part) => part !== null).join(" ")),
					email: user.primaryEmailAddress?.emailAddress ?? null,
					imageUrl: user.imageUrl,
				},
			]),
	);
}

/**
 * Every account whose name or email holds `query`, as Clerk searches them: names live in Clerk, so
 * a search of them starts here. Clerk answers a page at a time, so it is read to the end, or a
 * common name's applicants past the first page would go unfound:
 *   "Mohamed", 1,200 accounts → 3 calls, of 500, 500 and 200 → 1,200 ids
 *   "Galal", 3 accounts       → 1 call → 3 ids
 */
export async function searchPeople(query: string): Promise<UserId[]> {
	return await searchFrom({ clerk: await clerkClient(), query, offset: 0 });
}

/** The accounts matching `query` from the `offset`-th on, a page of SEARCH_PAGE at a time. */
async function searchFrom({
	clerk,
	query,
	offset,
}: {
	/** Clerk's client. */
	clerk: Clerk;
	/** What was typed. */
	query: string;
	/** How many matches the pages before have read: 0, 500, 1,000… */
	offset: number;
}): Promise<UserId[]> {
	const found = await clerk.users.getUserList({ query, limit: SEARCH_PAGE, offset });
	const ids = found.data.map((user) => asUserId(user.id));

	/** A page short of full is the last: 200 of 500 → no more to read. */
	if (found.data.length < SEARCH_PAGE) return ids;
	return [...ids, ...(await searchFrom({ clerk, query, offset: offset + SEARCH_PAGE }))];
}
