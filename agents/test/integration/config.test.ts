import { existsSync } from "node:fs";
import { CLOUDFLARE } from "@xhire/common";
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
	it("reads every secret a call needs from agents/.env, on the local stack", async () => {
		const config = await importFreshConfig();
		expect(config.livekit().url).toBe("ws://localhost:7880");
		expect(config.containers().url).toBe("http://localhost:8788");
		expect(config.temporal().url).toBe("http://localhost:7243");
		expect(config.database().kind).toBe("local");
		expect(config.r2().endpoint).toBe("http://localhost:9100");
		for (const group of [config.anthropic(), config.eleven()]) expect(group.key).not.toBe("");
	});
});

describe("in its container, with no agents/.env", () => {
	it("runs on production's services and environment variables alone", async () => {
		vi.mocked(existsSync).mockReturnValueOnce(false);
		const load = vi.spyOn(process, "loadEnvFile");
		vi.stubEnv("NODE_ENV", "production");
		vi.stubEnv("LIVEKIT_API_KEY", "key");
		vi.stubEnv("LIVEKIT_API_SECRET", "secret");
		vi.stubEnv("CLOUDFLARE_API_TOKEN", "token");
		const config = await importFreshConfig();
		expect(load).not.toHaveBeenCalled();
		expect(config.livekit().url).toBe("wss://livekit.xhire.net");
		expect(config.database()).toEqual({ kind: "remote", databaseId: CLOUDFLARE.database });
		expect(config.cloudflare()).toEqual({ accountId: CLOUDFLARE.account, token: "token" });
	});
});

it("refuses a secret that is missing", async () => {
	vi.stubEnv("TEMPORAL_API_KEY", "");
	const config = await importFreshConfig();
	expect(() => config.temporal()).toThrow();
});
