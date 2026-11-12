/**
 * Runs before every test file, unit and integration alike.
 *
 * Our container classes extend a fake `Container` (test/container.ts) instead of
 * @cloudflare/containers' own, as workerd's test runtime has no container runtime: the real class
 * throws as it is constructed without one, and could start nothing. The rest of that package
 * (`getRandom`) stays real, and so does every module of ours.
 */
import { reset } from "cloudflare:test";
import { resetContainers } from "@test/container";
import { afterEach, beforeEach, vi } from "vitest";

vi.mock("@cloudflare/containers", async (importOriginal) => {
	const fake = await import("@test/container");
	return fake.mockContainers(importOriginal);
});

/** Every test starts with no container started, each answering 503, and real time. */
beforeEach(() => {
	resetContainers();
});

/**
 * Real clocks back, after a test that stopped them, and every Durable Object's storage emptied,
 * its alarms with it, so no test sees another's seats, nor a sweep it set firing later.
 */
afterEach(async () => {
	vi.useRealTimers();
	await reset();
});
