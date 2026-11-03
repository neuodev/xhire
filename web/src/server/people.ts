import "server-only";

import { clerkClient } from "@clerk/nextjs/server";
import { asUserId, orNull, type UserId } from "@xhire/common";

import type { Person } from "@/components/applicants/person";

// Ids per Clerk call. They go in the URL, so 100 keeps it short.
const CLERK_LIMIT = 100;

// The candidates' Clerk accounts by user id. A deleted account is missing.
export async function readPeople(userIds: readonly UserId[]): Promise<Map<UserId, Person>> {
	const clerk = await clerkClient();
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
