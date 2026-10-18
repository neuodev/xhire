import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { z } from "zod";

/**
 * How Miniflare keeps a local R2 bucket on disk, under its state's r2/ folder (web's
 * .wrangler/state/v3/r2), read and written as Miniflare does:
 *
 *   miniflare-R2BucketObject/metadata.sqlite   Miniflare's own bookkeeping, no objects
 *   miniflare-R2BucketObject/<hash>.sqlite     the bucket's index: _mf_objects maps a key to a blob
 *   <bucket>/blobs/<blob id>                   one object's bytes
 *
 * Miniflare's own layout, not an API (the engine's clients/r2.ts reads it the same way): a new
 * wrangler may move it. Miniflare names a bucket's index itself, so the index must already
 * exist, as it does once web has stored a first file.
 */

const OBJECTS_DIR = "miniflare-R2BucketObject";
const METADATA_FILE = "metadata.sqlite";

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
 * The bucket's index, the one database in miniflare-R2BucketObject/ besides Miniflare's own
 * metadata.sqlite. Fails when there is none (web has not stored a file yet), or more than one,
 * as there would be with a second bucket, which r2dev could not tell apart.
 */
export async function findIndex(dir: string): Promise<string> {
	const objects = path.join(dir, OBJECTS_DIR);
	const names = existsSync(objects) ? await readdir(objects) : [];
	const indexes = names.filter((name) => name.endsWith(".sqlite") && name !== METADATA_FILE);
	const [index, ...others] = indexes;
	if (index === undefined || others.length > 0)
		throw new Error(
			`The local bucket at ${objects} has ${indexes.length} indexes, not one: run \`pnpm web dev\` and upload a file first`,
		);
	return path.join(objects, index);
}

/**
 * A new blob's id, from the time it is stored:
 *   blobId(1_700_000_000_000) → "<64 random hex digits>0000018bcfe56800"
 */
export function blobId(uploaded: number): string {
	const random = randomBytes(BLOB_RANDOM_BYTES).toString("hex");
	return `${random}${uploaded.toString(HEX).padStart(BLOB_TIME_DIGITS, "0")}`;
}

/** Runs `use` on the index, opened for it alone, and closes it whatever happens. */
function withIndex<T>(file: string, use: (index: DatabaseSync) => T): T {
	const index = new DatabaseSync(file, { timeout: BUSY_TIMEOUT_MS });
	try {
		return use(index);
	} finally {
		index.close();
	}
}

/** The key's row in the index, or null when the bucket does not hold it. */
export function readRow({ index, key }: { index: string; key: string }): ObjectRow | null {
	const row = withIndex(index, (database) =>
		database
			.prepare("SELECT blob_id, size, etag, http_metadata FROM _mf_objects WHERE key = ?")
			.get(key),
	);
	if (row === undefined) return null;
	const { blob_id, size, etag, http_metadata } = RowSchema.parse(row);
	const { contentType } = HttpMetadataSchema.parse(JSON.parse(http_metadata));
	return { blobId: blob_id, size, etag, contentType: contentType ?? null };
}

/**
 * Points the key at a blob already written, replacing the key's row if it had one, with the
 * columns Miniflare fills for an object stored in one go: no checksums or custom metadata.
 */
export function writeRow({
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
}): void {
	const httpMetadata = contentType === null ? {} : { contentType };
	withIndex(index, (database) =>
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
