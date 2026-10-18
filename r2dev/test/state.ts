import { mkdirSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

/**
 * A Miniflare state's r2/ folder in a fresh temporary folder, holding one empty bucket laid out
 * as `pnpm web dev` keeps one (see src/bucket.ts): the bucket's index, with Miniflare's columns,
 * next to Miniflare's own bookkeeping, and the bucket's blobs folder. `blobs()` lists the blob
 * files, to check that a replaced object's old blob is gone.
 *
 *   const { dir, index, blobs } = localState("xhire");
 *   new Bucket({ dir, name: "xhire" });
 */
export function localState(bucket: string): { dir: string; index: string; blobs: () => string[] } {
	const dir = mkdtempSync(path.join(tmpdir(), "r2dev-"));
	const objects = path.join(dir, "miniflare-R2BucketObject");
	const blobs = path.join(dir, bucket, "blobs");
	mkdirSync(objects);
	mkdirSync(blobs, { recursive: true });
	new DatabaseSync(path.join(objects, "metadata.sqlite")).close();

	const index = path.join(objects, `${crypto.randomUUID()}.sqlite`);
	const database = new DatabaseSync(index);
	database.exec(`CREATE TABLE _mf_objects (
		key TEXT PRIMARY KEY,
		blob_id TEXT,
		version TEXT NOT NULL,
		size INTEGER NOT NULL,
		etag TEXT NOT NULL,
		uploaded INTEGER NOT NULL,
		checksums TEXT NOT NULL,
		http_metadata TEXT NOT NULL,
		custom_metadata TEXT NOT NULL
	)`);
	database.close();

	return { dir, index, blobs: () => readdirSync(blobs) };
}

/** The bytes as an async stream of chunks, split as given: chunks("ab", "c") yields "ab", "c". */
export async function* chunks(...parts: (string | Uint8Array)[]): AsyncGenerator<Uint8Array> {
	for (const part of parts) yield typeof part === "string" ? Buffer.from(part) : part;
}

/** Everything a stream yields, as one string. */
export async function collect(source: AsyncIterable<Uint8Array>): Promise<string> {
	const parts: Uint8Array[] = [];
	for await (const part of source) parts.push(part);
	return Buffer.concat(parts).toString("utf8");
}
