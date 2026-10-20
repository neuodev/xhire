/**
 * How the engine's payload codec (engine/src/codec/offload.ts) marks a payload it kept in the
 * bucket, which web's codec server (web/src/server/codec.ts) reads back for the Temporal UI: a
 * reference, left in the run's history in the payload's place.
 *
 *   { metadata: { encoding: "binary/r2-offload-v1", "r2-bucket": "xhire",
 *     "r2-key": "temporal/payloads/7c1e…" }, data: <empty> }
 */

/**
 * The encoding a reference is marked with. Versioned: a new format of reference comes as a new
 * encoding (binary/r2-offload-v2), so histories written before still read.
 */
export const REFERENCE_ENCODING = "binary/r2-offload-v1";

/** The metadata keys of a reference: its encoding, and the bucket and key its payload is under. */
export const REFERENCE_KEYS = {
	encoding: "encoding",
	bucket: "r2-bucket",
	key: "r2-key",
};
