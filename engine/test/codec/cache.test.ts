import { afterEach, describe, expect, it, vi } from "vitest";

import { MAX_CACHED_BYTES, redisCache } from "@/codec/cache";

/** A port nothing listens on: Redis is down. */
const DOWN = "redis://127.0.0.1:1";

afterEach(() => {
	vi.restoreAllMocks();
});

describe("redisCache", () => {
	it("misses, and writes nothing, without throwing, while Redis is down", async () => {
		vi.spyOn(console, "warn").mockImplementation(() => {});
		const cache = redisCache(DOWN);

		expect(await cache.get("temporal/payloads/7c1e")).toBeNull();
		await cache.set("temporal/payloads/7c1e", new Uint8Array([1, 2, 3]));
		await cache.close();
	});

	it("never writes a payload above 5 MB", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		const cache = redisCache(DOWN);

		await cache.set("temporal/payloads/7c1e", new Uint8Array(MAX_CACHED_BYTES + 1));

		expect(warn).not.toHaveBeenCalledWith(expect.stringContaining("write failed"));
		await cache.close();
	});
});
