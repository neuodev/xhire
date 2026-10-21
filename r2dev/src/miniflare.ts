import { createHash, createHmac, randomBytes } from "node:crypto";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { z } from "zod";

import type { Listed } from "@/listing";
import { retryingIo } from "@/retry";

/**
 * How Miniflare keeps a local R2 bucket on disk, under its state's r2/ folder (web's
 * .wrangler/state/v3/r2), read and written as Miniflare does:
 *
 *   miniflare-R2BucketObject/<bucket's id>.sqlite   the bucket's index: _mf_objects maps a key to a blob
 *   miniflare-R2BucketObject/metadata.sqlite        workerd's own bookkeeping, no objects
 *   <bucket>/blobs/<blob id>                        one object's bytes
 *
 * Each bucket is a Durable Object of Miniflare's class R2BucketObject, so its index is named
 * after the object's id, which workerd derives from the bucket's name (indexId). r2dev works
 * out that name and creates the index and the blobs folder when they are missing, with
 * Miniflare's own schema; Miniflare creates its tables only if they do not exist, so it takes
 * the index over as its own. r2dev therefore works on a fresh checkout, before web has stored
 * anything.
 *
 * Miniflare's own layout, not an API (the engine's clients/r2.ts reads it the same way): a new
 * wrangler may move it.
 */

/**
 * The Durable Object class holding R2 buckets, which is also the folder of their indexes and
 * the key workerd derives their ids with.
 */
const BUCKET_CLASS = "miniflare-R2BucketObject";

/** workerd's Durable Object ids: 32 bytes, the name's hash then a check of it, 16 bytes each. */
const ID_HALF_BYTES = 16;

/**
 * Miniflare's R2 schema, as its bucket worker runs it on every start (miniflare's
 * src/workers/r2/bucket.worker.ts, SQL_SCHEMA), copied verbatim: an index r2dev creates is one
 * Miniflare would have created.
 */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS _mf_objects (
    key TEXT PRIMARY KEY,
    blob_id TEXT,
    version TEXT NOT NULL,
    size INTEGER NOT NULL,
    etag TEXT NOT NULL,
    uploaded INTEGER NOT NULL,
    checksums TEXT NOT NULL,
    http_metadata TEXT NOT NULL,
    custom_metadata TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS _mf_multipart_uploads (
    upload_id TEXT PRIMARY KEY,
    key TEXT NOT NULL,
    http_metadata TEXT NOT NULL,
    custom_metadata TEXT NOT NULL,
    state TINYINT DEFAULT 0 NOT NULL
);
CREATE TABLE IF NOT EXISTS _mf_multipart_parts (
    upload_id TEXT NOT NULL REFERENCES _mf_multipart_uploads(upload_id),
    part_number INTEGER NOT NULL,
    blob_id TEXT NOT NULL,
    size INTEGER NOT NULL,
    etag TEXT NOT NULL,
    checksum_md5 TEXT NOT NULL,
    object_key TEXT REFERENCES _mf_objects(key) DEFERRABLE INITIALLY DEFERRED,
    PRIMARY KEY (upload_id, part_number)
);
`;

/**
 * Miniflare's ids, in hex: a blob's is 32 random bytes, then the time it was stored in ms,
 * over 8 bytes (16 hex digits); an object's version is 16 random bytes.
 */
const BLOB_RANDOM_BYTES = 32;
const BLOB_TIME_DIGITS = 16;
const VERSION_BYTES = 16;
const HEX = 16;

/**
 * How long to wait for the index while web's Worker writes to it, in ms, before failing with
 * SQLITE_BUSY.
 */
const BUSY_TIMEOUT_MS = 5_000;

/** A row of _mf_objects, as Miniflare writes it. A blob id is null for an object stored in parts. */
const RowSchema = z.strictObject({
	blob_id: z.string().nullable(),
	size: z.number(),
	etag: z.string(),
	http_metadata: z.string(),
});

/** The metadata Miniflare keeps with an object: its content type, when one was given. */
const HttpMetadataSchema = z.looseObject({ contentType: z.string().optional() });

/** An object in the index: its blob (null when stored in parts), size, ETag and content type. */
export type ObjectRow = {
	blobId: string | null;
	size: number;
	etag: string;
	contentType: string | null;
};

/** The folder holding a bucket's blobs: <dir>/xhire/blobs for the bucket xhire. */
export function blobsDir({ dir, bucket }: { dir: string; bucket: string }): string {
	return path.join(dir, bucket, "blobs");
}

/**
 * The id workerd gives the Durable Object of a bucket, which names its index, as workerd's
 * idFromName derives it: with key = SHA-256 of the class ("miniflare-R2BucketObject"), the
 * first 16 bytes of HMAC-SHA-256(key, bucket's name), then the first 16 of HMAC-SHA-256(key,
 * those 16 bytes), in hex.
 *   indexId("xhire") → "e39e2211125323f4693c771e251b405f55c9ccaf565dba3b86b780f53950492e"
 */
export function indexId(bucket: string): string {
	const key = createHash("sha256").update(BUCKET_CLASS).digest();
	const name = createHmac("sha256", key).update(bucket).digest().subarray(0, ID_HALF_BYTES);
	const check = createHmac("sha256", key).update(name).digest().subarray(0, ID_HALF_BYTES);
	return Buffer.concat([name, check]).toString("hex");
}

/**
 * Makes sure the bucket exists in the state's r2/ folder, creating what is missing (its index,
 * with Miniflare's tables, and its blobs folder), and returns the index's path. Safe to run on
 * a bucket web already uses: nothing that exists is touched.
 *   await prepareBucket({ dir: "web/.wrangler/state/v3/r2", bucket: "xhire" })
 *   → "web/.wrangler/state/v3/r2/miniflare-R2BucketObject/e39e2211….sqlite"
 */
export async function prepareBucket({
	dir,
	bucket,
}: {
	dir: string;
	bucket: string;
}): Promise<string> {
	const indexes = path.join(dir, BUCKET_CLASS);
	await mkdir(indexes, { recursive: true });
	await mkdir(blobsDir({ dir, bucket }), { recursive: true });
	const index = path.join(indexes, `${indexId(bucket)}.sqlite`);
	await withIndex(index, (database) => database.exec(SCHEMA));
	return index;
}

/**
 * A new blob's id, from the time it is stored:
 *   blobId(1_700_000_000_000) → "<64 random hex digits>0000018bcfe56800"
 */
export function blobId(uploaded: number): string {
	const random = randomBytes(BLOB_RANDOM_BYTES).toString("hex");
	return `${random}${uploaded.toString(HEX).padStart(BLOB_TIME_DIGITS, "0")}`;
}

/**
 * Runs `use` on the index, opened for it alone, and closes it whatever happens; again, after a
 * pause, while SQLite fails to read or write the file (retry.ts). Every use is a single statement
 * that gives the same when run again, so a retry never stores twice.
 */
function withIndex<T>(file: string, use: (index: DatabaseSync) => T): Promise<T> {
	return retryingIo(() => {
		const index = new DatabaseSync(file, { timeout: BUSY_TIMEOUT_MS });
		try {
			return use(index);
		} finally {
			index.close();
		}
	});
}

/** The key's row in the index, or null when the bucket does not hold it. */
export async function readRow({
	index,
	key,
}: {
	index: string;
	key: string;
}): Promise<ObjectRow | null> {
	const row = await withIndex(index, (database) =>
		database
			.prepare("SELECT blob_id, size, etag, http_metadata FROM _mf_objects WHERE key = ?")
			.get(key),
	);
	if (row === undefined) return null;
	const { blob_id, size, etag, http_metadata } = RowSchema.parse(row);
	const { contentType } = HttpMetadataSchema.parse(JSON.parse(http_metadata));
	return { blobId: blob_id, size, etag, contentType: contentType ?? null };
}

/** A row of _mf_objects, as a listing reads it. */
const ListedRowSchema = z.strictObject({
	key: z.string(),
	size: z.number(),
	etag: z.string(),
	uploaded: z.number(),
});

/**
 * Every object whose key starts with the prefix, sorted by key byte by byte, as S3 sorts them
 * (SQLite's default BINARY order compares the keys' UTF-8 bytes):
 *   listRows({ index, prefix: "temporal/" }) → temporal/history/a, temporal/history/b, …
 *   listRows({ index, prefix: "" })          → every object
 */
export async function listRows({
	index,
	prefix,
}: {
	index: string;
	prefix: string;
}): Promise<Listed[]> {
	const rows = await withIndex(index, (database) =>
		database
			.prepare(
				"SELECT key, size, etag, uploaded FROM _mf_objects WHERE substr(key, 1, length(?)) = ? ORDER BY key",
			)
			.all(prefix, prefix),
	);
	return z.array(ListedRowSchema).parse(rows);
}

/** Takes the key's row out of the index; a key the bucket does not hold is left as it is. */
export async function deleteRow({ index, key }: { index: string; key: string }): Promise<void> {
	await withIndex(index, (database) =>
		database.prepare("DELETE FROM _mf_objects WHERE key = ?").run(key),
	);
}

/**
 * Points the key at a blob already written, replacing the key's row if it had one, with the
 * columns Miniflare fills for an object stored in one go: no checksums or custom metadata.
 */
export async function writeRow({
	index,
	key,
	blobId: blob,
	size,
	etag,
	uploaded,
	contentType,
}: {
	index: string;
	key: string;
	blobId: string;
	size: number;
	etag: string;
	uploaded: number;
	contentType: string | null;
}): Promise<void> {
	const httpMetadata = contentType === null ? {} : { contentType };
	await withIndex(index, (database) =>
		database
			.prepare(
				`INSERT OR REPLACE INTO _mf_objects
					(key, blob_id, version, size, etag, uploaded, checksums, http_metadata, custom_metadata)
					VALUES (?, ?, ?, ?, ?, ?, '{}', ?, '{}')`,
			)
			.run(
				key,
				blob,
				randomBytes(VERSION_BYTES).toString("hex"),
				size,
				etag,
				uploaded,
				JSON.stringify(httpMetadata),
			),
	);
}
