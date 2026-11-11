import { existsSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

/** Node's file system as it is, with existsSync watched so one test can say a file is not there. */
vi.mock("node:fs", async (importOriginal) => {
	const fs = await importOriginal<typeof import("node:fs")>();
	return { ...fs, existsSync: vi.fn(fs.existsSync) };
});

/** config.ts imported anew, so it reads agents/.env and parses its settings again. */
async function importFreshConfig() {
	vi.resetModules();
	const module = await import("@/config");
	return module.config;
}

describe("on a developer's machine", () => {
	it("reads every setting a call needs from agents/.env", async () => {
		const config = await importFreshConfig();
		expect(config.livekit().url).toMatch(/^wss?:\/\//);
		expect(config.containers().url).toMatch(/^https?:\/\//);
		expect(config.temporal().url).toMatch(/^https?:\/\//);
		expect(config.database().kind).toBe("local");
		expect(config.r2().endpoint).toMatch(/^https?:\/\//);
		for (const group of [config.anthropic(), config.eleven()]) expect(group.key).not.toBe("");
	});
});

describe("on the VPS, with no agents/.env", () => {
	it("runs on environment variables alone", async () => {
		vi.mocked(existsSync).mockReturnValueOnce(false);
		const load = vi.spyOn(process, "loadEnvFile");
		vi.stubEnv("LIVEKIT_URL", "wss://livekit.xhire.ai");
		vi.stubEnv("D1_FILE", "");
		vi.stubEnv("D1_DATABASE_ID", "a1b2c3");
		vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "account");
		vi.stubEnv("CLOUDFLARE_API_TOKEN", "token");
		const config = await importFreshConfig();
		expect(load).not.toHaveBeenCalled();
		expect(config.livekit().url).toBe("wss://livekit.xhire.ai");
		expect(config.database()).toEqual({ kind: "remote", databaseId: "a1b2c3" });
		expect(config.cloudflare()).toEqual({ accountId: "account", token: "token" });
	});
});

it("refuses a setting that is not what it should be", async () => {
	vi.stubEnv("TEMPORAL_HTTP_URL", "localhost:7233");
	const config = await importFreshConfig();
	expect(() => config.temporal()).toThrow();
});
