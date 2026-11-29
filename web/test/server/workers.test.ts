import { afterAll, describe, expect, it, vi } from "vitest";
import { getPlatformProxy } from "wrangler";

import { env } from "@/server/workers";

/**
 * wrangler.jsonc's bindings, as local Miniflare ones, the Worker's own types and all. Remote
 * bindings are off (`remoteBindings: false`): EMAIL is `remote` in wrangler.jsonc, which would open
 * a session to Cloudflare and need a CLOUDFLARE_API_TOKEN, while these tests read only D1's.
 */
const platform = await getPlatformProxy<CloudflareEnv>({
	configPath: "wrangler.jsonc",
	remoteBindings: false,
});

/** Only OpenNext's Cloudflare context is faked: the bindings, as worker.ts binds a request's. */
const context = vi.hoisted(() => ({ env: {} }));
vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: () => context }));

afterAll(async () => {
	await platform.dispose();
});

describe("env.DB", () => {
	it("is preview's database on a request to p.xhire.net", () => {
		context.env = { ...platform.env, DEPLOYMENT: "preview" };
		expect(env.DB).toBe(platform.env.PREVIEW_DB);
	});

	it("is main's database on a request to xhire.net", () => {
		context.env = { ...platform.env, DEPLOYMENT: "main" };
		expect(env.DB).toBe(platform.env.MAIN_DB);
	});

	it("is main's database under next dev, which binds no deployment", () => {
		context.env = { ...platform.env };
		expect(env.DB).toBe(platform.env.MAIN_DB);
	});
});
