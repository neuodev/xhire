import { safeAsync } from "@xhire/common";
import { Redis } from "ioredis";

/**
 * Redis in front of the offloaded payloads (offload.ts): a replay, or a worker picking up a
 * run another container started, reads the bytes from here instead of R2.
 *
 * A cache, never the truth: R2 holds every payload. A failing Redis (down, slow, a bad entry)
 * is logged and passed over, so losing it costs latency, never a run.
 */

/** How long an entry lives, in seconds: 7 days, an interview invitation's whole wait. */
const TTL_SECONDS = 7 * 24 * 60 * 60;

/**
 * The largest payload cached, in bytes: 5 MB. A bigger one would evict thousands of small,
 * often-read ones, so it is read from R2 every time.
 */
export const MAX_CACHED_BYTES = 5 * 1024 * 1024;

/**
 * The prefix of every key. Bumped (payloads:v2:) when the stored format changes, so new code
 * never reads an entry the old format wrote.
 */
const KEY_PREFIX = "payloads:v1:";

/** The bytes of offloaded payloads, by their key in the bucket. */
export type PayloadCache = {
	/** The bytes; null on a miss or any failure. */
	get(key: string): Promise<Uint8Array | null>;
	/** Keeps the bytes for TTL_SECONDS; nothing above MAX_CACHED_BYTES, and no failure thrown. */
	set(key: string, bytes: Uint8Array): Promise<void>;
	/** Closes the connection, on shutdown. */
	close(): Promise<void>;
};

/**
 * The cache on the Redis at `url`. The client connects at once, and gives up quickly on a Redis
 * that is down: a command sent while disconnected fails at once instead of queueing
 * (enableOfflineQueue), and is retried at most once (maxRetriesPerRequest), so a replay waits
 * one round trip at most before reading from R2.
 */
export function redisCache(url: string): PayloadCache {
	const client = new Redis(url, {
		lazyConnect: false,
		enableOfflineQueue: false,
		maxRetriesPerRequest: 1,
	});
	client.on("error", (error: Error) => {
		console.warn(JSON.stringify({ msg: "payload cache unreachable", error: error.message }));
	});

	return {
		async get(key) {
			const result = await safeAsync(() => client.getBuffer(KEY_PREFIX + key));
			if (result.succeeded()) return result.unwrap();
			warn("read", result.error());
			return null;
		},
		async set(key, bytes) {
			if (bytes.byteLength > MAX_CACHED_BYTES) return;
			const result = await safeAsync(() =>
				client.set(KEY_PREFIX + key, Buffer.from(bytes), "EX", TTL_SECONDS),
			);
			if (result.errored()) warn("write", result.error());
		},
		async close() {
			// A client that never connected cannot QUIT; disconnecting drops it either way.
			if (client.status === "wait") return client.disconnect();
			const quit = await safeAsync(() => client.quit());
			if (quit.errored()) client.disconnect();
		},
	};
}

/** Logs a failed read or write, which the codec passes over. */
function warn(what: "read" | "write", error: Error | undefined): void {
	console.warn(JSON.stringify({ msg: `payload cache ${what} failed`, error: error?.message }));
}
