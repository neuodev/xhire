/**
 * The engine's containers, each method called on its Durable Object directly. They extend a fake
 * `Container` (test/setup.ts, test/container.ts): no container runtime in workerd's tests.
 */
import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { readContainerByName, runtime } from "@test/container";
import { describe, expect, it, vi } from "vitest";

/** The name every test's engine container goes by. */
const NAME = "instance-0";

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

describe("startEngine", () => {
	it("starts the engine with its secrets, Redis's password among them", async () => {
		await runInDurableObject(env.ENGINE_MAIN_1_0_1.getByName(NAME), (engine) =>
			engine.startEngine(),
		);
		const container = readContainerByName(env.ENGINE_MAIN_1_0_1, NAME);
		expect(container.starts).toEqual([{ envVars: ENGINE_ENV }]);
		expect(container.status).toBe("running");
	});

	it("starts the engine-media worker the same way, from its own class", async () => {
		const stub = env.ENGINE_MEDIA_1_0_1.getByName(NAME);
		await runInDurableObject(stub, (engine) => engine.startEngine());
		expect(readContainerByName(env.ENGINE_MEDIA_1_0_1, NAME).starts).toEqual([
			{ envVars: ENGINE_ENV },
		]);
	});

	it("starts nothing in a container already running or healthy", async () => {
		const stub = env.ENGINE_MAIN_1_0_1.getByName(NAME);
		await runInDurableObject(stub, (engine) => engine.startEngine());
		await runInDurableObject(stub, (engine) => engine.startEngine());
		expect(readContainerByName(env.ENGINE_MAIN_1_0_1, NAME).starts).toHaveLength(1);

		readContainerByName(env.ENGINE_MAIN_1_0_1, NAME).status = "healthy";
		await runInDurableObject(stub, (engine) => engine.startEngine());
		expect(readContainerByName(env.ENGINE_MAIN_1_0_1, NAME).starts).toHaveLength(1);
	});

	it("passes on a start that failed, once logged", async () => {
		const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
		const failure = new Error("no capacity");
		runtime.failure = failure;
		await runInDurableObject(env.ENGINE_MAIN_1_0_1.getByName(NAME), async (engine) => {
			await expect(engine.startEngine()).rejects.toBe(failure);
		});
		expect(log).toHaveBeenCalledWith("container failed to start", failure);
	});
});

describe("onError", () => {
	it("logs the error and returns it", async () => {
		const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
		const failure = new Error("exited with code 1");
		const returned = await runInDurableObject(env.ENGINE_MAIN_1_0_1.getByName(NAME), (engine) =>
			engine.onError(failure),
		);
		expect(returned).toBe(failure);
		expect(log).toHaveBeenCalledWith("container failed to start", failure);
	});
});
