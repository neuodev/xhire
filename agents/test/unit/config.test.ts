import { existsSync } from "node:fs";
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
	it("reads the server and its key pair", async () => {
		vi.stubEnv("LIVEKIT_URL", "ws://localhost:7880");
		vi.stubEnv("LIVEKIT_API_KEY", "devkey");
		vi.stubEnv("LIVEKIT_API_SECRET", "secret");
		const config = await importFreshConfig();
		expect(config.livekit()).toEqual({
			url: "ws://localhost:7880",
			apiKey: "devkey",
			apiSecret: "secret",
		});
	});

	it("takes wss:// live", async () => {
		vi.stubEnv("LIVEKIT_URL", "wss://livekit.xhire.ai");
		vi.stubEnv("LIVEKIT_API_KEY", "key");
		vi.stubEnv("LIVEKIT_API_SECRET", "secret");
		const config = await importFreshConfig();
		expect(config.livekit().url).toBe("wss://livekit.xhire.ai");
	});

	it("refuses a URL that is not a WebSocket's", async () => {
		vi.stubEnv("LIVEKIT_URL", "https://livekit.xhire.ai");
		vi.stubEnv("LIVEKIT_API_KEY", "key");
		vi.stubEnv("LIVEKIT_API_SECRET", "secret");
		const config = await importFreshConfig();
		expect(() => config.livekit()).toThrow();
	});
});

describe("containers", () => {
	it("reads the Worker and its token", async () => {
		vi.stubEnv("CONTAINERS_URL", "http://localhost:8788");
		vi.stubEnv("EGRESS_TOKEN", "token");
		const config = await importFreshConfig();
		expect(config.containers()).toEqual({ url: "http://localhost:8788", token: "token" });
	});

	it("refuses a missing token", async () => {
		vi.stubEnv("CONTAINERS_URL", "https://containers.xhire.ai");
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
	it("is the local SQLite file when D1_FILE is set", async () => {
		vi.stubEnv("D1_FILE", "../web/.wrangler/state/v3/d1/db.sqlite");
		vi.stubEnv("D1_DATABASE_ID", "a1b2c3");
		const config = await importFreshConfig();
		expect(config.database()).toEqual({
			kind: "local",
			file: "../web/.wrangler/state/v3/d1/db.sqlite",
		});
	});

	it("is the remote database when D1_FILE is empty", async () => {
		vi.stubEnv("D1_FILE", "");
		vi.stubEnv("D1_DATABASE_ID", "a1b2c3");
		const config = await importFreshConfig();
		expect(config.database()).toEqual({ kind: "remote", databaseId: "a1b2c3" });
	});

	it("refuses neither", async () => {
		vi.stubEnv("D1_FILE", undefined);
		vi.stubEnv("D1_DATABASE_ID", undefined);
		const config = await importFreshConfig();
		expect(() => config.database()).toThrow();
	});
});

describe("r2", () => {
	it("reads the bucket and its S3 keys", async () => {
		vi.stubEnv("R2_S3_ENDPOINT", "http://localhost:9100");
		vi.stubEnv("R2_ACCESS_KEY_ID", "devkey");
		vi.stubEnv("R2_SECRET_ACCESS_KEY", "secret");
		vi.stubEnv("R2_BUCKET", "xhire");
		const config = await importFreshConfig();
		expect(config.r2()).toEqual({
			endpoint: "http://localhost:9100",
			accessKeyId: "devkey",
			secretAccessKey: "secret",
			bucket: "xhire",
		});
	});

	it("refuses a missing bucket", async () => {
		vi.stubEnv("R2_S3_ENDPOINT", "https://account.r2.cloudflarestorage.com");
		vi.stubEnv("R2_ACCESS_KEY_ID", "key");
		vi.stubEnv("R2_SECRET_ACCESS_KEY", "secret");
		vi.stubEnv("R2_BUCKET", undefined);
		const config = await importFreshConfig();
		expect(() => config.r2()).toThrow();
	});
});

describe("cloudflare", () => {
	it("reads the account and its token", async () => {
		vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "account");
		vi.stubEnv("CLOUDFLARE_API_TOKEN", "token");
		const config = await importFreshConfig();
		expect(config.cloudflare()).toEqual({ accountId: "account", token: "token" });
	});

	it("refuses a missing account", async () => {
		vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", undefined);
		vi.stubEnv("CLOUDFLARE_API_TOKEN", "token");
		const config = await importFreshConfig();
		expect(() => config.cloudflare()).toThrow();
	});
});

describe("gateway", () => {
	it("reads the account and its token", async () => {
		vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "account");
		vi.stubEnv("AI_GATEWAY_TOKEN", "token");
		const config = await importFreshConfig();
		expect(config.gateway()).toEqual({ accountId: "account", token: "token" });
	});

	it("refuses a missing token", async () => {
		vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "account");
		vi.stubEnv("AI_GATEWAY_TOKEN", undefined);
		const config = await importFreshConfig();
		expect(() => config.gateway()).toThrow();
	});
});

describe("temporal", () => {
	it("reads the HTTP API and its key", async () => {
		vi.stubEnv("TEMPORAL_HTTP_URL", "http://localhost:7243");
		vi.stubEnv("TEMPORAL_API_KEY", "jwt");
		const config = await importFreshConfig();
		expect(config.temporal()).toEqual({ url: "http://localhost:7243", apiKey: "jwt" });
	});

	it("refuses a URL that is not HTTP's", async () => {
		vi.stubEnv("TEMPORAL_HTTP_URL", "localhost:7233");
		vi.stubEnv("TEMPORAL_API_KEY", "jwt");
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
