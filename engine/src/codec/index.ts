import type { PayloadCodec } from "@temporalio/common";
import { getObject, putObject } from "@/clients/r2";
import { redisCache } from "@/codec/cache";
import { offloadCodec, type PayloadStore } from "@/codec/offload";
import { config } from "@/config";

/**
 * The engine's payload codec (offload.ts), on web's bucket (clients/r2.ts) and the Redis the
 * settings name: plugged into the worker, and closed with it.
 *
 *   const payloads = payloadCodec();
 *   Worker.create({ …, dataConverter: { payloadCodecs: [payloads.codec] } });
 *   await payloads.close();
 */
export function payloadCodec(): { codec: PayloadCodec; close: () => Promise<void> } {
	const cache = redisCache(config.redis().url);
	const codec = offloadCodec({ store: r2Store(), cache });
	return { codec, close: () => cache.close() };
}

/** How an offloaded payload is stored: Temporal's protobuf bytes. */
const PAYLOAD_TYPE = "application/x-protobuf";

/** The payloads' bucket: R2, through the engine's client. */
function r2Store(): PayloadStore {
	return {
		bucket: config.r2().bucket,
		put: (key, bytes) => putObject({ key, bytes, contentType: PAYLOAD_TYPE }),
		async get(key) {
			const bytes = await getObject(key);
			if (bytes === null) throw new Error(`The bucket holds no offloaded payload at ${key}`);
			return bytes;
		},
	};
}
