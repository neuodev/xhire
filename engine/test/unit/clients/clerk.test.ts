/**
 * Clerk's Backend API client (src/clients/clerk.ts), with Clerk faked at fetch: people read by id
 * and searched by name, a person's contact, and an organisation's name.
 */
import { ApplicationFailure } from "@temporalio/activity";
import { OrgIdSchema, UserIdSchema } from "@xhire/common";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { readContact, readOrganizationName, readPeople, searchPeople } from "@/clients/clerk";

const GALAL = UserIdSchema.parse("user_2Z8sQ8gGNEc4UvQ0Lq7c1sOBbXa");
const OMAR = UserIdSchema.parse("user_2Z8sQ8gGNEc4UvQ0Lq7c1sOBbXb");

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
	it("finds the accounts whose name or email holds the text, the first 500", async () => {
		const fetch = vi
			.spyOn(globalThis, "fetch")
			.mockResolvedValue(Response.json([{ id: GALAL, first_name: "Galal" }, { id: OMAR }]));

		expect(await searchPeople("Galal Ahmed")).toEqual([GALAL, OMAR]);
		const [url, init] = fetch.mock.calls.at(0) ?? [];
		expect(String(url)).toBe("https://api.clerk.com/v1/users?query=Galal+Ahmed&limit=500");
		expect(init).toMatchObject({ headers: { authorization: "Bearer sk_test" } });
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
	const XHIRE = OrgIdSchema.parse("org_2Z8sQ8gGNEc4UvQ0Lq7c1sOBbXc");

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
