import path from "node:path";
import { migratedFile } from "@test/db";
import { describe, expect, it, vi } from "vitest";

/** The agents workspace, which a relative D1_FILE is resolved from. */
const AGENTS = path.join(import.meta.dirname, "../..");

/** database.ts imported anew, so it plugs in the database the environment stubbed now names. */
async function freshModels() {
	vi.resetModules();
	const module = await import("@/database");
	return module.models;
}

describe("in development", () => {
	it("queries the local SQLite file D1_FILE names", async () => {
		vi.stubEnv("D1_FILE", migratedFile());
		const models = await freshModels();
		const maadi = await models.locations.find(null, "Maadi");
		expect(maadi?.name.en).toBe("Maadi");
	});

	it("resolves a relative D1_FILE from agents/", async () => {
		vi.stubEnv("D1_FILE", path.relative(AGENTS, migratedFile()));
		const models = await freshModels();
		expect(await models.locations.find(null, "Maadi")).not.toBeNull();
	});
});

describe("in production", () => {
	it("queries D1 over Cloudflare's REST API", async () => {
		vi.stubEnv("D1_FILE", "");
		vi.stubEnv("D1_DATABASE_ID", "a1b2c3");
		vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "account");
		vi.stubEnv("CLOUDFLARE_API_TOKEN", "token");
		/** D1's answer: no rows, so no such location. */
		const fetch = vi.fn(async () =>
			Response.json({
				success: true,
				errors: [],
				result: [{ results: [], meta: { changes: 0, last_row_id: 0 } }],
			}),
		);
		vi.stubGlobal("fetch", fetch);
		const models = await freshModels();
		expect(await models.locations.find(null, "Maadi")).toBeNull();
		expect(fetch).toHaveBeenCalledWith(
			"https://api.cloudflare.com/client/v4/accounts/account/d1/database/a1b2c3/query",
			expect.objectContaining({
				headers: expect.objectContaining({ authorization: "Bearer token" }),
			}),
		);
	});
});

it("is made at the first query, so importing it needs no settings", async () => {
	vi.stubEnv("D1_FILE", undefined);
	vi.stubEnv("D1_DATABASE_ID", undefined);
	const models = await freshModels();
	await expect(models.locations.find(null, "Maadi")).rejects.toThrow();
});
