/** bindDeployment: which deployment's database and buckets each host gets, on wrangler.jsonc's bindings. */
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { getPlatformProxy } from "wrangler";

import { bindDeployment } from "@/deployment/bindings";

/**
 * wrangler.jsonc's bindings, as local Miniflare ones, the Worker's own types and all, in memory
 * (`persist: false`): never web/.wrangler/state, the local stack's data, which `pnpm dev` and the
 * engine may hold open, and where a second workerd fails at start (SQLITE_BUSY). Remote bindings
 * are off (`remoteBindings: false`): EMAIL is `remote` in wrangler.jsonc, which would open a
 * session to Cloudflare and need a CLOUDFLARE_API_TOKEN, while these tests bind no email.
 */
const platform = await getPlatformProxy<CloudflareEnv>({
	configPath: "wrangler.jsonc",
	persist: false,
	remoteBindings: false,
});

afterEach(() => {
	vi.unstubAllEnvs();
});

afterAll(async () => {
	await platform.dispose();
});

describe("bindDeployment", () => {
	it("binds main's own on xhire.net", () => {
		vi.stubEnv("NODE_ENV", "production");

		const bound = bindDeployment(new Request("https://xhire.net/r/jobs"), platform.env);

		expect(bound.DEPLOYMENT).toBe("main");
		expect(bound.BUCKET).toBe(platform.env.BUCKET);
		expect(bound.NEXT_INC_CACHE_R2_BUCKET).toBe(platform.env.NEXT_INC_CACHE_R2_BUCKET);
	});

	it("binds preview's files and cached pages in main's place on p.xhire.net", () => {
		vi.stubEnv("NODE_ENV", "production");

		const bound = bindDeployment(new Request("https://p.xhire.net/r/jobs"), platform.env);

		expect(bound.DEPLOYMENT).toBe("preview");
		expect(bound.BUCKET).toBe(platform.env.PREVIEW_BUCKET);
		expect(bound.NEXT_INC_CACHE_R2_BUCKET).toBe(platform.env.PREVIEW_NEXT_INC_CACHE_R2_BUCKET);
		expect(bound.PUBLIC_BUCKET).toBe(platform.env.PUBLIC_BUCKET);
	});
});
