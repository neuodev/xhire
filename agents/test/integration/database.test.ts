import path from "node:path";
import { migratedFile } from "@test/db";
import { describe, expect, it, vi } from "vitest";

/** The agents workspace, which a relative D1_FILE is resolved from. */
const AGENTS = path.join(import.meta.dirname, "../..");

/**
 * database.ts imported anew, so it plugs in the database the environment names now: at once in
 * development, and in production only once a call connects it (connectDb).
 */
async function freshDatabase() {
	vi.resetModules();
	return import("@/database");
}

describe("in development", () => {
	it("queries the web's local D1 file, as agents/.env names it", async () => {
		const { models } = await freshDatabase();
		const maadi = await models.locations.find(null, "Maadi");
		expect(maadi?.name.en).toBe("Maadi");
	});

	it("queries any SQLite file D1_FILE names, a relative one resolved from agents/", async () => {
		vi.stubEnv("D1_FILE", path.relative(AGENTS, migratedFile()));
		const { models } = await freshDatabase();
		expect(await models.locations.find(null, "Maadi")).not.toBeNull();
	});
});

describe("in production", () => {
	it.each(["main", "preview"] as const)(
		"queries the %s call's D1 over Cloudflare's REST API, which refuses credentials it does not know",
		async (deployment) => {
			vi.stubEnv("NODE_ENV", "production");
			vi.stubEnv("CLOUDFLARE_API_TOKEN", "not-a-token");
			const { connectDb, models } = await freshDatabase();
			connectDb(deployment);
			await expect(models.locations.find(null, "Maadi")).rejects.toThrow(
				/^D1 query failed \(HTTP 4\d\d\)/,
			);
		},
	);
});

it("is made at the first query, so importing it needs no settings", async () => {
	vi.stubEnv("D1_FILE", "");
	const { models } = await freshDatabase();
	await expect(models.locations.find(null, "Maadi")).rejects.toThrow();
});
