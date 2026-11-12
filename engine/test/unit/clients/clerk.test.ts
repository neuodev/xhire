/**
 * Clerk's Backend API client (src/clients/clerk.ts), with Clerk faked at fetch: people read by id
 * and searched by name, a person's contact, and an organisation's name.
 */
import { ApplicationFailure } from "@temporalio/activity";
import { OrgIdSchema, UserIdSchema } from "@xhire/common";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { readContact, readOrganizationName, readPeople, searchPeople } from "@/clients/clerk";

const GALAL = UserIdSchema.parse("5d2a9c41-6e3b-4f8a-b1c7-9e0f2d4a6b8c");
const OMAR = UserIdSchema.parse("8a4e1f03-2b6c-4d9e-a5f7-1c3b5d7e9f0a");

beforeEach(() => {
	vi.stubEnv("CLERK_SECRET_KEY", "sk_test");
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
});

describe("readPeople", () => {
	it("names each person by their first and last name, with their primary email", async () => {
		const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(
			Response.json([
				{
					id: GALAL,
					first_name: "Galal",
					last_name: "Ahmed",
					primary_email_address_id: "idn_2",
					email_addresses: [
						{ id: "idn_1", email_address: "old@example.com" },
						{ id: "idn_2", email_address: "galal@example.com" },
					],
					image_url: "https://img.clerk.com/galal",
				},
				{
					id: OMAR,
					first_name: null,
					last_name: null,
					primary_email_address_id: null,
					email_addresses: [],
				},
			]),
		);

		const people = await readPeople([GALAL, OMAR]);

		expect(people.get(GALAL)).toEqual({ name: "Galal Ahmed", email: "galal@example.com" });
		expect(people.get(OMAR)).toEqual({ name: null, email: null });
		const [url, init] = fetch.mock.calls.at(0) ?? [];
		expect(String(url)).toBe(
			`https://api.clerk.com/v1/users?limit=100&user_id=${GALAL}&user_id=${OMAR}`,
		);
		expect(init).toMatchObject({ headers: { authorization: "Bearer sk_test" } });
	});

	it("asks for no one when there is no one to read", async () => {
		const fetch = vi.spyOn(globalThis, "fetch");

		expect((await readPeople([])).size).toBe(0);
		expect(fetch).not.toHaveBeenCalled();
	});

	it("gives up at once when Clerk refuses the key", async () => {
		vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("Unauthorized", { status: 401 }));

		const error = await readPeople([GALAL]).catch((caught: unknown) => caught);

		expect(error).toBeInstanceOf(ApplicationFailure);
		expect(error).toMatchObject({ type: "ClerkRequestRejected", nonRetryable: true });
	});
});

describe("searchPeople", () => {
	it("finds the accounts whose name or email holds the text, in one request when they fit", async () => {
		const fetch = vi
			.spyOn(globalThis, "fetch")
			.mockResolvedValue(Response.json([{ id: GALAL, first_name: "Galal" }, { id: OMAR }]));

		expect(await searchPeople("Galal Ahmed")).toEqual([GALAL, OMAR]);
		expect(fetch).toHaveBeenCalledOnce();
		const [url, init] = fetch.mock.calls.at(0) ?? [];
		expect(String(url)).toBe("https://api.clerk.com/v1/users?query=Galal+Ahmed&limit=500&offset=0");
		expect(init).toMatchObject({ headers: { authorization: "Bearer sk_test" } });
	});

	it("reads page after page until one is short of full, so no match past the first 500 is lost", async () => {
		/** `count` accounts from the `from`-th on, each its own id. */
		const accounts = (count: number, from: number) =>
			Array.from({ length: count }, (_, index) => ({
				id: UserIdSchema.parse(`user_${from + index}`),
			}));
		const fetch = vi
			.spyOn(globalThis, "fetch")
			.mockResolvedValueOnce(Response.json(accounts(500, 0)))
			.mockResolvedValueOnce(Response.json(accounts(200, 500)));

		const found = await searchPeople("Mohamed");

		expect(found).toHaveLength(700);
		expect(found.at(-1)).toBe(UserIdSchema.parse("user_699"));
		expect(
			fetch.mock.calls.map(([url]) => new URL(String(url)).searchParams.get("offset")),
		).toEqual(["0", "500"]);
	});

	it("finds no one when no account matches", async () => {
		vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json([]));

		expect(await searchPeople("Omar")).toEqual([]);
	});
});

describe("readContact", () => {
	it("reads the person's first name and primary email", async () => {
		vi.spyOn(globalThis, "fetch").mockResolvedValue(
			Response.json([
				{
					id: OMAR,
					first_name: "Omar",
					last_name: "Hassan",
					primary_email_address_id: "idn_1",
					email_addresses: [{ id: "idn_1", email_address: "omar@xhire.net" }],
				},
			]),
		);

		expect(await readContact(OMAR)).toEqual({ firstName: "Omar", email: "omar@xhire.net" });
	});

	it("reads a blank first name as none", async () => {
		vi.spyOn(globalThis, "fetch").mockResolvedValue(
			Response.json([
				{
					id: OMAR,
					first_name: " ",
					last_name: null,
					primary_email_address_id: null,
					email_addresses: [],
				},
			]),
		);

		expect(await readContact(OMAR)).toEqual({ firstName: null, email: null });
	});

	it("gives null for a deleted account", async () => {
		vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json([]));

		expect(await readContact(OMAR)).toBeNull();
	});
});

describe("readOrganizationName", () => {
	const XHIRE = OrgIdSchema.parse("3e2d1c0b-8a9f-4e7d-9c6b-5a4f3e2d1c0b");

	it("reads the organisation's name", async () => {
		const fetch = vi
			.spyOn(globalThis, "fetch")
			.mockResolvedValue(Response.json({ id: XHIRE, name: "Xhire" }));

		expect(await readOrganizationName(XHIRE)).toBe("Xhire");
		const [url] = fetch.mock.calls.at(0) ?? [];
		expect(String(url)).toBe(`https://api.clerk.com/v1/organizations/${XHIRE}`);
	});

	it("gives up at once on a deleted organisation", async () => {
		vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("Not Found", { status: 404 }));

		const error = await readOrganizationName(XHIRE).catch((caught: unknown) => caught);

		expect(error).toMatchObject({ type: "ClerkRequestRejected", nonRetryable: true });
	});
});
