import type { PayloadCodec } from "@temporalio/common";
import { BUCKET_BY_DEPLOYMENT } from "@xhire/common";

import { getObject, putObject } from "@/clients/r2";
import { redisCache } from "@/codec/cache";
import { offloadCodec, type PayloadStore } from "@/codec/offload";
import { config } from "@/config";

/**
 * The bucket every offloaded payload goes to, both deployments': main's, `xhire`. The codec runs
 * outside any activity, where no deployment can be told, and a payload is Temporal's, not a
 * deployment's data.
 */
const PAYLOADS_BUCKET = BUCKET_BY_DEPLOYMENT.main;

/**
 * The engine's payload codec (offload.ts), on main's bucket (PAYLOADS_BUCKET, clients/r2.ts) and
 * the Redis the settings name: plugged into the worker, and closed with it.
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
		bucket: PAYLOADS_BUCKET,
		put: (key, bytes) =>
			putObject({ key, bytes, contentType: PAYLOAD_TYPE, bucket: PAYLOADS_BUCKET }),
		async get(key) {
			const bytes = await getObject(key, PAYLOADS_BUCKET);
			if (bytes === null) throw new Error(`The bucket holds no offloaded payload at ${key}`);
			return bytes;
		},
	};
}
