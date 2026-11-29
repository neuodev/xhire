/**
 * The candidates' accounts, read from Clerk: who they are by user id, and a search of them by name
 * read page after page to its end. Only Clerk's SDK is faked, and server-only.
 */
import { asUserId } from "@xhire/common";
import { afterEach, describe, expect, it, vi } from "vitest";

import { readPeople, searchPeople } from "@/server/people";

vi.mock("server-only", () => ({}));

/** What Clerk's getUserList was asked for, and the page it answers. */
const clerk = vi.hoisted(() => ({
	getUserList: vi.fn<(params: Record<string, unknown>) => Promise<{ data: User[] }>>(),
}));

vi.mock("@clerk/nextjs/server", () => ({
	clerkClient: async () => ({ users: { getUserList: clerk.getUserList } }),
}));

/** A Clerk account, as much of one as the server reads. */
type User = {
	id: string;
	firstName: string | null;
	lastName: string | null;
	primaryEmailAddress: { emailAddress: string } | null;
	imageUrl: string;
};

/** Clerk's limit on a page of a search. */
const SEARCH_PAGE = 500;

/** An account named Galal, numbered `n`: user_1, user_2… */
function user(n: number): User {
	return {
		id: `user_${n}`,
		firstName: "Galal",
		lastName: "Ahmed",
		primaryEmailAddress: { emailAddress: `galal${n}@example.com` },
		imageUrl: `https://img.clerk.com/${n}`,
	};
}

/** `count` accounts from the `from`-th on: users(2, 3) → user_3, user_4. */
function users(count: number, from = 1): User[] {
	return Array.from({ length: count }, (_, index) => user(from + index));
}

afterEach(() => {
	clerk.getUserList.mockReset();
});

describe("searchPeople", () => {
	it("finds every account in one call when Clerk's first page is not full", async () => {
		clerk.getUserList.mockResolvedValueOnce({ data: users(3) });

		expect(await searchPeople("Galal")).toEqual(["user_1", "user_2", "user_3"].map(asUserId));
		expect(clerk.getUserList).toHaveBeenCalledExactlyOnceWith({
			query: "Galal",
			limit: SEARCH_PAGE,
			offset: 0,
		});
	});

	it("reads page after page until one is short of full, so no match past the first is lost", async () => {
		clerk.getUserList
			.mockResolvedValueOnce({ data: users(SEARCH_PAGE) })
			.mockResolvedValueOnce({ data: users(SEARCH_PAGE, SEARCH_PAGE + 1) })
			.mockResolvedValueOnce({ data: users(200, 2 * SEARCH_PAGE + 1) });

		const found = await searchPeople("Mohamed");

		expect(found).toHaveLength(1_200);
		expect(found.at(-1)).toBe(asUserId("user_1200"));
		expect(clerk.getUserList.mock.calls.map(([params]) => params.offset)).toEqual([0, 500, 1_000]);
	});

	it("asks once more after an exactly full page, and stops at the empty one", async () => {
		clerk.getUserList
			.mockResolvedValueOnce({ data: users(SEARCH_PAGE) })
			.mockResolvedValueOnce({ data: [] });

		expect(await searchPeople("Omar")).toHaveLength(SEARCH_PAGE);
		expect(clerk.getUserList).toHaveBeenCalledTimes(2);
	});
});

describe("readPeople", () => {
	it("reads each account by id, a hundred ids a call, with its name, email and photo", async () => {
		clerk.getUserList.mockImplementation(async (params) => ({
			data: users(Array.isArray(params.userId) ? params.userId.length : 0),
		}));
		const ids = Array.from({ length: 230 }, (_, index) => asUserId(`user_${index + 1}`));

		const people = await readPeople(ids);

		expect(clerk.getUserList).toHaveBeenCalledTimes(3);
		expect(people.get(asUserId("user_1"))).toEqual({
			name: "Galal Ahmed",
			email: "galal1@example.com",
			imageUrl: "https://img.clerk.com/1",
		});
	});

	it("names no one with neither name, and gives no email for an account without one", async () => {
		clerk.getUserList.mockResolvedValueOnce({
			data: [{ ...user(1), firstName: null, lastName: null, primaryEmailAddress: null }],
		});

		expect((await readPeople([asUserId("user_1")])).get(asUserId("user_1"))).toEqual({
			name: null,
			email: null,
			imageUrl: "https://img.clerk.com/1",
		});
	});
});
