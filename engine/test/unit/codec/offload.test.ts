import { defaultPayloadConverter, type Payload } from "@temporalio/common";
import { REFERENCE_ENCODING } from "@xhire/workflows";
import { describe, expect, it } from "vitest";

import type { PayloadCache } from "@/codec/cache";
import { OFFLOAD_BYTES, offloadCodec, type PayloadStore } from "@/codec/offload";

const decoder = new TextDecoder();

/** A bucket in memory, keeping what is put in it. */
function memoryStore(): PayloadStore & { objects: Map<string, Uint8Array> } {
	const objects = new Map<string, Uint8Array>();
	return {
		bucket: "xhire",
		objects,
		async put(key, bytes) {
			objects.set(key, bytes);
		},
		async get(key) {
			const bytes = objects.get(key);
			if (bytes === undefined) throw new Error(`No object at ${key}`);
			return bytes;
		},
	};
}

/** A cache in memory, keeping what is set in it. */
function memoryCache(): PayloadCache & { entries: Map<string, Uint8Array> } {
	const entries = new Map<string, Uint8Array>();
	return {
		entries,
		async get(key) {
			return entries.get(key) ?? null;
		},
		async set(key, bytes) {
			entries.set(key, bytes);
		},
		async close() {},
	};
}

/** A value as the SDK turns it into a payload: JSON, with its encoding in the metadata. */
function payloadOf(value: unknown): Payload {
	return defaultPayloadConverter.toPayload(value);
}

/** A prompt of `characters`, as an activity would pass one. */
function prompt(characters: number): string {
	return "x".repeat(characters);
}

/** A metadata entry of the payload, as text. */
function meta(payload: Payload | undefined, name: string): string | undefined {
	const value = payload?.metadata?.[name];
	if (value === undefined || value === null) return undefined;
	return decoder.decode(value);
}

describe("offloadCodec", () => {
	it("leaves a payload under 1 KiB in the history, as it is", async () => {
		const store = memoryStore();
		const codec = offloadCodec({ store, cache: memoryCache() });
		const small = payloadOf({ kind: "applied" });

		expect(await codec.encode([small])).toEqual([small]);
		expect(store.objects.size).toBe(0);
	});

	it("keeps a larger payload in the bucket and the cache, and leaves a reference to it", async () => {
		const store = memoryStore();
		const cache = memoryCache();
		const codec = offloadCodec({ store, cache });
		const large = payloadOf(prompt(OFFLOAD_BYTES));

		const [reference] = await codec.encode([large]);

		expect(reference?.data).toEqual(new Uint8Array(0));
		expect(meta(reference, "encoding")).toBe(REFERENCE_ENCODING);
		expect(meta(reference, "r2-bucket")).toBe("xhire");
		const key = meta(reference, "r2-key");
		if (key === undefined) throw new Error("the reference should name its key");
		expect(key).toMatch(/^temporal\/payloads\/[0-9a-f-]{36}$/u);
		expect(store.objects.has(key)).toBe(true);
		expect(cache.entries.get(key)).toEqual(store.objects.get(key));
	});

	it("reads a reference back to the very value, from the cache", async () => {
		const store = memoryStore();
		const codec = offloadCodec({ store, cache: memoryCache() });
		const value = { prompt: prompt(5_000), sources: ["cv", "linkedin"] };

		const encoded = await codec.encode([payloadOf(value)]);
		store.objects.clear();
		const [decoded] = await codec.decode(encoded);

		if (decoded === undefined) throw new Error("the payload should decode");
		expect(defaultPayloadConverter.fromPayload(decoded)).toEqual(value);
	});

	it("reads from the bucket on a cache miss, and caches it for the next replay", async () => {
		const store = memoryStore();
		const cache = memoryCache();
		const codec = offloadCodec({ store, cache });
		const value = prompt(2_000);

		const encoded = await codec.encode([payloadOf(value)]);
		cache.entries.clear();
		const [decoded] = await codec.decode(encoded);

		if (decoded === undefined) throw new Error("the payload should decode");
		expect(defaultPayloadConverter.fromPayload(decoded)).toBe(value);
		expect(cache.entries.size).toBe(1);
	});

	it("passes over a cache entry it cannot read, for the bucket's", async () => {
		const store = memoryStore();
		const cache = memoryCache();
		const codec = offloadCodec({ store, cache });
		const value = prompt(2_000);

		const encoded = await codec.encode([payloadOf(value)]);
		for (const key of cache.entries.keys()) cache.entries.set(key, new Uint8Array([255, 255]));
		const [decoded] = await codec.decode(encoded);

		if (decoded === undefined) throw new Error("the payload should decode");
		expect(defaultPayloadConverter.fromPayload(decoded)).toBe(value);
	});

	it("passes a payload that is no reference through, and refuses a reference with no key", async () => {
		const codec = offloadCodec({ store: memoryStore(), cache: memoryCache() });
		const small = payloadOf("hello");

		expect(await codec.decode([small])).toEqual([small]);
		const keyless: Payload = {
			metadata: { encoding: new TextEncoder().encode(REFERENCE_ENCODING) },
			data: new Uint8Array(0),
		};
		await expect(codec.decode([keyless])).rejects.toThrow("An offloaded payload has no r2-key");
	});

	it("keeps a payload with no data in the history", async () => {
		const codec = offloadCodec({ store: memoryStore(), cache: memoryCache() });
		const empty: Payload = { metadata: {} };

		expect(await codec.encode([empty])).toEqual([empty]);
	});
});
