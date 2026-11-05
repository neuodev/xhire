import "server-only";

import { clerkClient } from "@clerk/nextjs/server";
import { asUserId, orNull, type UserId } from "@xhire/common";

import type { Person } from "@/components/applicants/person";

/** Ids per Clerk call. They go in the URL, so 100 keeps it short. */
const CLERK_LIMIT = 100;

/** The most accounts a name search finds: Clerk's limit for one call. */
const SEARCH_LIMIT = 500;

/** The candidates' Clerk accounts by user id. A deleted account is missing. */
export async function readPeople(userIds: readonly UserId[]): Promise<Map<UserId, Person>> {
	const clerk = await clerkClient();

	/** The ids in batches of CLERK_LIMIT: 230 ids → 3 calls, of 100, 100 and 30. */
	const batches = Array.from({ length: Math.ceil(userIds.length / CLERK_LIMIT) }, (_, index) =>
		userIds.slice(index * CLERK_LIMIT, (index + 1) * CLERK_LIMIT),
	);
	const pages = await Promise.all(
		batches.map((ids) => clerk.users.getUserList({ userId: ids, limit: CLERK_LIMIT })),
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
 * The accounts whose name or email holds `query`, as Clerk searches them, the first SEARCH_LIMIT
 * only: names live in Clerk, so a search of them starts here.
 */
export async function searchPeople(query: string): Promise<UserId[]> {
	const clerk = await clerkClient();
	const found = await clerk.users.getUserList({ query, limit: SEARCH_LIMIT });
	return found.data.map((user) => asUserId(user.id));
}
