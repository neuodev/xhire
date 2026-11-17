/**
 * The engine's containers, as the Worker Controller starts them through the Worker's public route
 * (`exports.default.fetch`). They extend a fake `Container` (test/setup.ts, test/container.ts): no
 * container runtime in workerd's tests.
 */
import { env, exports } from "cloudflare:workers";
import { readContainerByName, runtime } from "@test/container";
import { buildRequest } from "@test/request";
import { describe, expect, it, vi } from "vitest";

/** The Durable Object every request lands on with a pool of one (getRandom). */
const FIRST_INSTANCE = "instance-0";

/** The engine's secrets, each under the engine's own name for it (engine/src/config.ts). */
const ENGINE_ENV = {
	TEMPORAL_API_KEY: env.TEMPORAL_API_KEY,
	CLOUDFLARE_API_TOKEN: env.CLOUDFLARE_API_TOKEN,
	APIFY_TOKEN: env.APIFY_TOKEN,
	GITHUB_TOKEN: env.GITHUB_TOKEN,
	ANTHROPIC_API_KEY: env.ANTHROPIC_API_KEY,
	CLERK_SECRET_KEY: env.CLERK_SECRET_KEY,
	STREAM_SECRET: env.STREAM_SECRET,
	LIVEKIT_API_KEY: env.LIVEKIT_API_KEY,
	LIVEKIT_API_SECRET: env.LIVEKIT_API_SECRET,
	R2_ACCESS_KEY_ID: env.R2_ACCESS_KEY_ID,
	R2_SECRET_ACCESS_KEY: env.R2_SECRET_ACCESS_KEY,
	REDIS_PASSWORD: env.REDIS_PASSWORD,
};

/** Asks the Worker for a worker of `deployment`'s build 1.0.1, as the Worker Controller does. */
function invoke(deployment: string): Promise<Response> {
	const body = JSON.stringify({ namespace: "xhire", deployment, build_id: "1.0.1" });
	const token = env.WORKER_CONTROLLER_TOKEN;
	return exports.default.fetch(buildRequest({ path: "/", token, body }));
}

describe("an engine worker asked for", () => {
	it("starts with the engine's secrets, Redis's password among them, on either deployment", async () => {
		await invoke("engine-main");
		await invoke("engine-media");
		expect(readContainerByName(env.ENGINE_MAIN_1_0_1, FIRST_INSTANCE).starts).toEqual([
			{ envVars: ENGINE_ENV },
		]);
		const media = readContainerByName(env.ENGINE_MEDIA_1_0_1, FIRST_INSTANCE);
		expect(media.starts).toEqual([{ envVars: ENGINE_ENV }]);
	});

	it("is not started again while it runs, or once healthy", async () => {
		await invoke("engine-main");
		await invoke("engine-main");
		readContainerByName(env.ENGINE_MAIN_1_0_1, FIRST_INSTANCE).status = "healthy";
		const again = await invoke("engine-main");
		expect(again.status).toBe(202);
		expect(readContainerByName(env.ENGINE_MAIN_1_0_1, FIRST_INSTANCE).starts).toHaveLength(1);
	});

	it("is started anew once it stopped", async () => {
		await invoke("engine-main");
		readContainerByName(env.ENGINE_MAIN_1_0_1, FIRST_INSTANCE).status = "stopped";
		await invoke("engine-main");
		expect(readContainerByName(env.ENGINE_MAIN_1_0_1, FIRST_INSTANCE).starts).toHaveLength(2);
	});

	it("fails the request when it would not start, its error logged", async () => {
		const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
		runtime.failure = new Error("no capacity");
		await expect(invoke("engine-main")).rejects.toThrow("no capacity");
		expect(log).toHaveBeenCalledWith("container failed to start", runtime.failure);
	});
});
