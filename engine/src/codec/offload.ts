import type { Payload, PayloadCodec } from "@temporalio/common";
import proto from "@temporalio/proto";
import { safe } from "@xhire/common";
import { REFERENCE_ENCODING, REFERENCE_KEYS } from "@xhire/workflows";

import type { PayloadCache } from "@/codec/cache";

/**
 * Temporal's protobuf types. The package is CommonJS whose entry re-exports another file, which
 * hides its names from Node's ESM loader: `import { temporal }` fails as the worker starts, so
 * the module comes in whole and `temporal` is read off it.
 */
const { temporal } = proto;

/** The bucket the payloads' bytes are kept in, by key: R2 (clients/r2.ts). */
export type PayloadStore = {
	readonly bucket: string;
	put(key: string, bytes: Uint8Array): Promise<void>;
	/** The bytes under the key; throws when the bucket holds none. */
	get(key: string): Promise<Uint8Array>;
};

/**
 * The payload codec every payload of the engine's runs passes through: workflow and activity
 * inputs and results, signals' events. A payload of OFFLOAD_BYTES or more is kept in the bucket
 * (PayloadStore), under temporal/payloads/<uuid> beside Temporal's archive (temporal/archive/),
 * and only a reference to it stays in the run's history; a smaller one passes through as it is.
 * Reading a reference back takes the bytes from Redis (cache.ts) when it has them, from the
 * bucket otherwise.
 *
 * So activities pass whatever they need through the workflow, a CV's text or a plan, however
 * large, and the history stays small: Temporal suggests continuing as new at some 4 MiB of it,
 * and every replay reads it all. The bucket is web's, through clients/r2.ts.
 *
 *   encode([{ metadata: { encoding: "json/plain" }, data: <a 40 KB prompt> }])
 *   → [{ metadata: { encoding: "binary/r2-offload-v1", "r2-bucket": "xhire",
 *        "r2-key": "temporal/payloads/7c1e…" }, data: <empty> }]
 */

/**
 * The size, in bytes, from which a payload is offloaded: 1 KiB. Small enough that nearly every
 * payload of substance leaves the history; a reference is some 100 bytes.
 */
export const OFFLOAD_BYTES = 1024;

/** How a reference is marked, and where it points: shared with web's codec server. */
const { encoding: ENCODING, bucket: BUCKET, key: KEY } = REFERENCE_KEYS;

/**
 * Where offloaded payloads are kept in the bucket: with the rest of Temporal's, apart from its
 * other files. A reference holds its whole key, so payloads kept under an earlier prefix still
 * read back.
 */
const KEY_PREFIX = "temporal/payloads";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** The codec, over this bucket and this cache. */
export function offloadCodec({
	store,
	cache,
}: {
	store: PayloadStore;
	cache: PayloadCache;
}): PayloadCodec {
	/**
	 * Keeps a large payload in the bucket, then in the cache for the replay that will read it,
	 * and returns the reference. Metadata the payload carried stays on the reference, under the
	 * codec's own three keys.
	 */
	async function offload(payload: Payload): Promise<Payload> {
		const size = payload.data?.byteLength;
		// A payload with no data (an undefined result) is as small as one gets.
		if (size === undefined || size < OFFLOAD_BYTES) return payload;
		const key = `${KEY_PREFIX}/${crypto.randomUUID()}`;
		const bytes = temporal.api.common.v1.Payload.encode(payload).finish();
		await store.put(key, bytes);
		await cache.set(key, bytes);
		return {
			metadata: {
				...payload.metadata,
				[ENCODING]: encoder.encode(REFERENCE_ENCODING),
				[BUCKET]: encoder.encode(store.bucket),
				[KEY]: encoder.encode(key),
			},
			data: new Uint8Array(0),
		};
	}

	/**
	 * The payload a reference points to, from the cache, or from the bucket, then cached; any
	 * other payload as it is. An entry the cache holds but cannot be read is passed over for the
	 * bucket's.
	 */
	async function fetch(payload: Payload): Promise<Payload> {
		if (meta(payload, ENCODING) !== REFERENCE_ENCODING) return payload;
		const key = meta(payload, KEY);
		if (key === null) throw new Error(`An offloaded payload has no ${KEY}`);
		const cached = await cache.get(key);
		if (cached !== null) {
			const read = safe(() => temporal.api.common.v1.Payload.decode(cached));
			if (read.succeeded()) return read.unwrap();
		}
		const bytes = await store.get(key);
		await cache.set(key, bytes);
		return temporal.api.common.v1.Payload.decode(bytes);
	}

	return {
		encode: (payloads) => Promise.all(payloads.map(offload)),
		decode: (payloads) => Promise.all(payloads.map(fetch)),
	};
}

/** A metadata entry, as text; null when the payload has none by that name. */
function meta(payload: Payload, name: string): string | null {
	const value = payload.metadata?.[name];
	if (value === undefined || value === null) return null;
	return decoder.decode(value);
}
