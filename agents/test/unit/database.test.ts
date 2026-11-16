import path from "node:path";
import { migratedFile } from "@test/db";
import { CLOUDFLARE, DATABASE_BY_DEPLOYMENT, type Deployment } from "@xhire/common";
import { describe, expect, it, vi } from "vitest";

/** The agents workspace, which a relative D1_FILE is resolved from. */
const AGENTS = path.join(import.meta.dirname, "../..");

/**
 * database.ts imported anew, so it plugs in the database the environment stubbed now names: at
 * once in development, and in production only once a call connects it (connectDb).
 */
async function freshDatabase() {
	vi.resetModules();
	return import("@/database");
}

/**
 * D1's REST API faked, answering every query with no rows (so no such location), the fake
 * returned so a test reads the URL each query went to.
 */
function fakeD1() {
	const fetch = vi.fn(async () =>
		Response.json({
			success: true,
			errors: [],
			result: [{ results: [], meta: { changes: 0, last_row_id: 0 } }],
		}),
	);
	vi.stubGlobal("fetch", fetch);
	return fetch;
}

/**
 * The URL of D1's REST API for a deployment's database:
 *   main → https://api.cloudflare.com/client/v4/accounts/71ff…/d1/database/2d45adc9-…/query
 */
function d1Url(deployment: Deployment): string {
	return `https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE.account}/d1/database/${DATABASE_BY_DEPLOYMENT[deployment]}/query`;
}

describe("in development", () => {
	it("queries the local SQLite file D1_FILE names", async () => {
		vi.stubEnv("D1_FILE", migratedFile());
		const { models } = await freshDatabase();
		const maadi = await models.locations.find(null, "Maadi");
		expect(maadi?.name.en).toBe("Maadi");
	});

	it("resolves a relative D1_FILE from agents/", async () => {
		vi.stubEnv("D1_FILE", path.relative(AGENTS, migratedFile()));
		const { models } = await freshDatabase();
		expect(await models.locations.find(null, "Maadi")).not.toBeNull();
	});

	it("keeps the local file for a preview call, the local stack being main alone", async () => {
		vi.stubEnv("D1_FILE", migratedFile());
		const { connectDb, models } = await freshDatabase();
		connectDb("preview");
		expect(await models.locations.find(null, "Maadi")).not.toBeNull();
	});
});

describe("in production", () => {
	it.each(["main", "preview"] as const)(
		"queries the %s call's D1 database over Cloudflare's REST API",
		async (deployment) => {
			vi.stubEnv("NODE_ENV", "production");
			vi.stubEnv("CLOUDFLARE_API_TOKEN", "token");
			const fetch = fakeD1();
			const { connectDb, models } = await freshDatabase();
			connectDb(deployment);
			expect(await models.locations.find(null, "Maadi")).toBeNull();
			expect(fetch).toHaveBeenCalledWith(
				d1Url(deployment),
				expect.objectContaining({
					headers: expect.objectContaining({ authorization: "Bearer token" }),
				}),
			);
		},
	);

	it("refuses a query before a call connects it, rather than reach the wrong database", async () => {
		vi.stubEnv("NODE_ENV", "production");
		vi.stubEnv("CLOUDFLARE_API_TOKEN", "token");
		const fetch = fakeD1();
		const { models } = await freshDatabase();
		await expect(models.locations.find(null, "Maadi")).rejects.toThrow();
		expect(fetch).not.toHaveBeenCalled();
	});
});

it("is made at the first query, so importing it needs no settings", async () => {
	vi.stubEnv("D1_FILE", undefined);
	const { models } = await freshDatabase();
	await expect(models.locations.find(null, "Maadi")).rejects.toThrow();
});
