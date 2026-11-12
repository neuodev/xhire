import { existsSync } from "node:fs";
import { CLOUDFLARE } from "@xhire/common";
import { describe, expect, it, vi } from "vitest";

/** agents/.env, which config.ts loads when it is there. */
const ENV_FILE = new URL("../../.env", import.meta.url);

/** config.ts imported anew, so it parses its settings again from the environment stubbed now. */
async function importFreshConfig() {
	vi.resetModules();
	const module = await import("@/config");
	return module.config;
}

describe("agents/.env", () => {
	it("is loaded when it is there", async () => {
		vi.mocked(existsSync).mockReturnValueOnce(true);
		const load = vi.spyOn(process, "loadEnvFile").mockImplementation(() => undefined);
		await importFreshConfig();
		expect(load).toHaveBeenCalledWith(ENV_FILE);
	});

	it("is skipped when it is not", async () => {
		const load = vi.spyOn(process, "loadEnvFile");
		await importFreshConfig();
		expect(load).not.toHaveBeenCalled();
	});
});

describe("livekit", () => {
	it("reads the local server and the key pair", async () => {
		vi.stubEnv("LIVEKIT_API_KEY", "devkey");
		vi.stubEnv("LIVEKIT_API_SECRET", "secret");
		const config = await importFreshConfig();
		expect(config.livekit()).toEqual({
			url: "ws://localhost:7880",
			apiKey: "devkey",
			apiSecret: "secret",
		});
	});

	it("is production's server in production", async () => {
		vi.stubEnv("NODE_ENV", "production");
		vi.stubEnv("LIVEKIT_API_KEY", "key");
		vi.stubEnv("LIVEKIT_API_SECRET", "secret");
		const config = await importFreshConfig();
		expect(config.livekit().url).toBe("wss://livekit.xhire.net");
	});

	it("refuses a missing secret", async () => {
		vi.stubEnv("LIVEKIT_API_KEY", "key");
		vi.stubEnv("LIVEKIT_API_SECRET", undefined);
		const config = await importFreshConfig();
		expect(() => config.livekit()).toThrow();
	});
});

describe("containers", () => {
	it("reads the local Worker and its token", async () => {
		vi.stubEnv("EGRESS_TOKEN", "token");
		const config = await importFreshConfig();
		expect(config.containers()).toEqual({ url: "http://localhost:8788", token: "token" });
	});

	it("is containers.xhire.net in production", async () => {
		vi.stubEnv("NODE_ENV", "production");
		vi.stubEnv("EGRESS_TOKEN", "token");
		const config = await importFreshConfig();
		expect(config.containers().url).toBe("https://containers.xhire.net");
	});

	it("refuses a missing token", async () => {
		vi.stubEnv("EGRESS_TOKEN", undefined);
		const config = await importFreshConfig();
		expect(() => config.containers()).toThrow();
	});
});

/** The settings that are one API key each, by name and the variable it comes from. */
const KEYS = [
	["anthropic", "ANTHROPIC_API_KEY"],
	["eleven", "ELEVEN_API_KEY"],
	["openai", "OPENAI_API_KEY"],
	["gemini", "GEMINI_API_KEY"],
	["vertex", "VERTEX_API_KEY"],
] as const;

describe.each(KEYS)("%s", (name, variable) => {
	it(`reads ${variable}`, async () => {
		vi.stubEnv(variable, "key-1");
		const config = await importFreshConfig();
		expect(config[name]()).toEqual({ key: "key-1" });
	});

	it(`refuses an empty ${variable}`, async () => {
		vi.stubEnv(variable, "");
		const config = await importFreshConfig();
		expect(() => config[name]()).toThrow();
	});
});

describe("database", () => {
	it("is the local SQLite file D1_FILE names in development", async () => {
		vi.stubEnv("D1_FILE", "../web/.wrangler/state/v3/d1/db.sqlite");
		const config = await importFreshConfig();
		expect(config.database()).toEqual({
			kind: "local",
			file: "../web/.wrangler/state/v3/d1/db.sqlite",
		});
	});

	it("refuses development without D1_FILE", async () => {
		vi.stubEnv("D1_FILE", "");
		const config = await importFreshConfig();
		expect(() => config.database()).toThrow();
	});

	it("is production's D1 database in production, whatever D1_FILE says", async () => {
		vi.stubEnv("NODE_ENV", "production");
		vi.stubEnv("D1_FILE", "../web/.wrangler/state/v3/d1/db.sqlite");
		const config = await importFreshConfig();
		expect(config.database()).toEqual({ kind: "remote", databaseId: CLOUDFLARE.database });
	});
});

describe("r2", () => {
	it("reads r2dev, the bucket and the S3 keys in development", async () => {
		vi.stubEnv("R2_ACCESS_KEY_ID", "devkey");
		vi.stubEnv("R2_SECRET_ACCESS_KEY", "secret");
		const config = await importFreshConfig();
		expect(config.r2()).toEqual({
			endpoint: "http://localhost:9100",
			bucket: "xhire",
			accessKeyId: "devkey",
			secretAccessKey: "secret",
		});
	});

	it("is R2's own endpoint in production", async () => {
		vi.stubEnv("NODE_ENV", "production");
		vi.stubEnv("R2_ACCESS_KEY_ID", "key");
		vi.stubEnv("R2_SECRET_ACCESS_KEY", "secret");
		const config = await importFreshConfig();
		expect(config.r2().endpoint).toBe(`https://${CLOUDFLARE.account}.r2.cloudflarestorage.com`);
	});

	it("refuses a missing key", async () => {
		vi.stubEnv("R2_ACCESS_KEY_ID", undefined);
		vi.stubEnv("R2_SECRET_ACCESS_KEY", "secret");
		const config = await importFreshConfig();
		expect(() => config.r2()).toThrow();
	});
});

describe("cloudflare", () => {
	it("reads our account and the token", async () => {
		vi.stubEnv("CLOUDFLARE_API_TOKEN", "token");
		const config = await importFreshConfig();
		expect(config.cloudflare()).toEqual({ accountId: CLOUDFLARE.account, token: "token" });
	});

	it("refuses a missing token", async () => {
		vi.stubEnv("CLOUDFLARE_API_TOKEN", undefined);
		const config = await importFreshConfig();
		expect(() => config.cloudflare()).toThrow();
	});
});

describe("gateway", () => {
	it("reads our account and the token", async () => {
		vi.stubEnv("AI_GATEWAY_TOKEN", "token");
		const config = await importFreshConfig();
		expect(config.gateway()).toEqual({ accountId: CLOUDFLARE.account, token: "token" });
	});

	it("refuses a missing token", async () => {
		vi.stubEnv("AI_GATEWAY_TOKEN", undefined);
		const config = await importFreshConfig();
		expect(() => config.gateway()).toThrow();
	});
});

describe("temporal", () => {
	it("reads the local HTTP API and the key", async () => {
		vi.stubEnv("TEMPORAL_API_KEY", "jwt");
		const config = await importFreshConfig();
		expect(config.temporal()).toEqual({ url: "http://localhost:7243", apiKey: "jwt" });
	});

	it("is temporal.xhire.net in production", async () => {
		vi.stubEnv("NODE_ENV", "production");
		vi.stubEnv("TEMPORAL_API_KEY", "jwt");
		const config = await importFreshConfig();
		expect(config.temporal().url).toBe("https://temporal.xhire.net");
	});

	it("refuses a missing key", async () => {
		vi.stubEnv("TEMPORAL_API_KEY", "");
		const config = await importFreshConfig();
		expect(() => config.temporal()).toThrow();
	});
});

it("parses each group once, keeping what it read first", async () => {
	vi.stubEnv("ANTHROPIC_API_KEY", "first");
	const config = await importFreshConfig();
	expect(config.anthropic().key).toBe("first");
	vi.stubEnv("ANTHROPIC_API_KEY", "second");
	expect(config.anthropic().key).toBe("first");
});
