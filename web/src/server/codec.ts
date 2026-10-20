import "server-only";

import { BinaryReader, base64Decode, base64Encode, WireType } from "@bufbuild/protobuf/wire";
import { REFERENCE_ENCODING, REFERENCE_KEYS } from "@xhire/workflows";
import { z } from "zod";

import { bucket } from "@/server/bucket";

/**
 * A payload decoder that runs on Cloudflare Workers, for our codec server
 * (app/api/temporal/codec): the Temporal UI hands it a run's payloads, and it gives back each
 * offloaded one read from the bucket, so the UI shows the plan, the reports and the activities'
 * inputs instead of a reference. Web Crypto, the R2 binding and @bufbuild/protobuf's wire reader
 * only: no Node API, and not @temporalio/proto, too large for a Worker.
 *
 * The engine's payload codec (engine/src/codec/offload.ts) keeps a payload of 1 KiB or more in the
 * bucket, under temporal/payloads/<uuid>, as Temporal's protobuf bytes, and leaves only a
 * reference to it in the run's history:
 *
 *   { metadata: { encoding: "binary/r2-offload-v1", "r2-bucket": "xhire",
 *     "r2-key": "temporal/payloads/7c1e…" }, data: <empty> }
 *
 * The reference's format is the contract both share (@xhire/workflows, payloads.ts). Decoding
 * only: the UI never encodes.
 */

/** A Temporal payload: metadata entries and data, as bytes. */
type Payload = { metadata: Record<string, Uint8Array>; data: Uint8Array };

/** How a reference is marked, and where it points. */
const { encoding: ENCODING, key: KEY } = REFERENCE_KEYS;

/** The fields of temporal.api.common.v1.Payload, and of its metadata map's entries. */
const PAYLOAD_METADATA = 1;
const PAYLOAD_DATA = 2;
const ENTRY_KEY = 1;
const ENTRY_VALUE = 2;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/**
 * Payloads as a codec server takes and gives them (Temporal's remote codec protocol, POST
 * /decode): proto3 JSON, each metadata value and the data in base64, either left out when empty.
 *
 *   { payloads: [{ metadata: { encoding: "YmluYXJ5L3Iy…" }, data: "" }] }
 */
const PayloadJsonSchema = z.strictObject({
	metadata: z.record(z.string(), z.string()).default({}),
	data: z.string().default(""),
});

export const PayloadsJsonSchema = z.strictObject({ payloads: z.array(PayloadJsonSchema) });

export type PayloadsJson = z.output<typeof PayloadsJsonSchema>;

/** The payloads, each reference read back from the bucket, the others as they are. */
export async function decodePayloads({ payloads }: PayloadsJson): Promise<PayloadsJson> {
	const decoded = await Promise.all(payloads.map(payloadFromJson).map(decodePayload));
	return { payloads: decoded.map(payloadToJson) };
}

/** A reference read back to the payload it points to; any other payload as it is. */
async function decodePayload(payload: Payload): Promise<Payload> {
	const key = offloadedKey(payload);
	if (key === null) return payload;
	const object = await bucket().get(key);
	if (object === null) throw new Error(`The bucket holds no offloaded payload at ${key}`);
	return payloadFromBytes(new Uint8Array(await object.arrayBuffer()));
}

/**
 * The bucket key a reference points to; null for a payload that is no reference. Throws for a
 * reference that names no key.
 */
function offloadedKey(payload: Payload): string | null {
	if (meta(payload, ENCODING) !== REFERENCE_ENCODING) return null;
	const key = meta(payload, KEY);
	if (key === null) throw new Error(`An offloaded payload has no ${KEY}`);
	return key;
}

/** A metadata entry, as text; null when the payload has none by that name. */
function meta(payload: Payload, name: string): string | null {
	const value = payload.metadata[name];
	if (value === undefined) return null;
	return decoder.decode(value);
}

/** One field of a protobuf message: its number, and its value's bytes. */
type Field = { fieldNo: number; bytes: Uint8Array };

/**
 * The length-delimited fields of a protobuf message, in order. A protobuf message is its fields,
 * one after another, each a key, then a value:
 *
 * - the key is a varint holding the field's number and its wire type, `(fieldNo << 3) | wireType`
 *   (0x0A is field 1, wire type 2), which bufbuild's reader calls the tag;
 * - the wire type says how the value is stored, so a reader can step over a field it does not
 *   know: 0 a varint, 1 and 5 eight and four fixed bytes, 2 length-delimited (a varint length,
 *   then that many bytes), which strings, bytes and nested messages all are.
 *
 * Temporal's Payload holds only length-delimited fields: its metadata map's entries (field 1,
 * each a message of its own, { 1: key, 2: value }) and its data (field 2). So these are kept,
 * and any other field, such as one a newer Temporal adds, is skipped. The reader's `pos` is how
 * far into the bytes it has read, `len` how many there are.
 *
 *   { metadata: { encoding: "json/plain" }, data: "\"hi\"" }, 30 bytes:
 *   0A 16                   field 1, length 22: a metadata entry
 *      0A 08 "encoding"     its field 1 (key), length 8
 *      12 0A "json/plain"   its field 2 (value), length 10
 *   12 04 "\"hi\""          field 2, length 4: the data
 *   → [{ fieldNo: 1, bytes: <the entry's 22> }, { fieldNo: 2, bytes: "\"hi\"" }]
 *
 * Throws on bytes that are no protobuf message.
 */
function fieldsOf(bytes: Uint8Array): Field[] {
	const reader = new BinaryReader(bytes);
	const fields: Field[] = [];
	while (reader.pos < reader.len) {
		const [fieldNo, wireType] = reader.tag();
		if (wireType === WireType.LengthDelimited) fields.push({ fieldNo, bytes: reader.bytes() });
		else reader.skip(wireType, fieldNo);
	}
	return fields;
}

/**
 * A field's value: the last one, as protobuf reads a field written twice; empty bytes when it is
 * absent, proto3's default.
 */
function fieldValue(fields: readonly Field[], fieldNo: number): Uint8Array {
	const last = fields.filter((field) => field.fieldNo === fieldNo).at(-1);
	if (last === undefined) return new Uint8Array(0);
	return last.bytes;
}

/** One entry of a payload's metadata map: its key and its value. */
function metadataEntry(bytes: Uint8Array): [string, Uint8Array] {
	const fields = fieldsOf(bytes);
	return [decoder.decode(fieldValue(fields, ENTRY_KEY)), fieldValue(fields, ENTRY_VALUE)];
}

/**
 * The payload these bytes are, as temporal.api.common.v1.Payload writes them: its metadata
 * entries (field 1, a map<string, bytes>) and its data (field 2); fields it does not know are
 * skipped, as protobuf readers do.
 */
function payloadFromBytes(bytes: Uint8Array): Payload {
	const fields = fieldsOf(bytes);
	const entries = fields
		.filter((field) => field.fieldNo === PAYLOAD_METADATA)
		.map((field) => metadataEntry(field.bytes));
	return { metadata: Object.fromEntries(entries), data: fieldValue(fields, PAYLOAD_DATA) };
}

/** A payload from JSON, as a codec server takes it. */
function payloadFromJson({ metadata, data }: PayloadsJson["payloads"][number]): Payload {
	const entries = Object.entries(metadata).map(([key, value]) => [key, base64Decode(value)]);
	return { metadata: Object.fromEntries(entries), data: base64Decode(data) };
}

/** A payload as JSON, as a codec server gives it. */
function payloadToJson({ metadata, data }: Payload): PayloadsJson["payloads"][number] {
	const entries = Object.entries(metadata).map(([key, value]) => [key, base64Encode(value)]);
	return { metadata: Object.fromEntries(entries), data: base64Encode(data) };
}

/** The shortest secret the codec server accepts: 32 characters, as long as a SHA-256 hash. */
const MIN_SECRET_LENGTH = 32;

/** CODEC_SECRET, which the Temporal UI's codec endpoint carries in its path. */
const SecretSchema = z
	.string()
	.min(MIN_SECRET_LENGTH, `CODEC_SECRET must be at least ${MIN_SECRET_LENGTH} characters`);

/**
 * Whether `secret` is CODEC_SECRET. Their hashes are compared, not the texts: how long a string
 * comparison takes tells how much of it matched, and a guesser cannot steer a hash's bytes, so
 * timing the check says nothing of the secret.
 */
export async function isCodecSecret(secret: string): Promise<boolean> {
	const expected = SecretSchema.parse(process.env.CODEC_SECRET);
	const [given, wanted] = await Promise.all([sha256(secret), sha256(expected)]);
	return given === wanted;
}

/** The SHA-256 hash of the text's UTF-8 bytes, in base64. */
async function sha256(text: string): Promise<string> {
	const hash = await crypto.subtle.digest("SHA-256", encoder.encode(text));
	return base64Encode(new Uint8Array(hash));
}
