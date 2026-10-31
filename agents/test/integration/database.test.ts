import path from "node:path";
import { migratedFile } from "@test/db";
import { describe, expect, it, vi } from "vitest";

/** The agents workspace, which a relative D1_FILE is resolved from. */
const AGENTS = path.join(import.meta.dirname, "../..");

/** database.ts imported anew, so it plugs in the database the environment names now. */
async function freshModels() {
	vi.resetModules();
	const module = await import("@/database");
	return module.models;
}

describe("in development", () => {
	it("queries the web's local D1 file, as agents/.env names it", async () => {
		const models = await freshModels();
		const maadi = await models.locations.find(null, "Maadi");
		expect(maadi?.name.en).toBe("Maadi");
	});

	it("queries any SQLite file D1_FILE names, a relative one resolved from agents/", async () => {
		vi.stubEnv("D1_FILE", path.relative(AGENTS, migratedFile()));
		const models = await freshModels();
		expect(await models.locations.find(null, "Maadi")).not.toBeNull();
	});
});

describe("in production", () => {
	it("queries D1 over Cloudflare's REST API, which refuses credentials it does not know", async () => {
		vi.stubEnv("D1_FILE", "");
		vi.stubEnv("D1_DATABASE_ID", "00000000-0000-0000-0000-000000000000");
		vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "00000000000000000000000000000000");
		vi.stubEnv("CLOUDFLARE_API_TOKEN", "not-a-token");
		const models = await freshModels();
		await expect(models.locations.find(null, "Maadi")).rejects.toThrow(
			/^D1 query failed \(HTTP 4\d\d\)/,
		);
	});
});

it("is made at the first query, so importing it needs no settings", async () => {
	vi.stubEnv("D1_FILE", "");
	vi.stubEnv("D1_DATABASE_ID", "");
	const models = await freshModels();
	await expect(models.locations.find(null, "Maadi")).rejects.toThrow();
});
