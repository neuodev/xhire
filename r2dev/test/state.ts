import { mkdirSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { indexId } from "@/miniflare";

/**
 * A Miniflare state's r2/ folder in a fresh temporary folder, holding one empty bucket as
 * `pnpm web dev` would have left it (see src/miniflare.ts): the bucket's index, named after its
 * Durable Object id, with Miniflare's objects table, next to workerd's own bookkeeping, and the
 * bucket's blobs folder. `blobs()` lists the blob files, to check that a replaced object's old
 * blob is gone.
 *
 *   const { dir, index, blobs } = localState("xhire");
 *   new Bucket({ dir, name: "xhire" });
 */
export function localState(bucket: string): { dir: string; index: string; blobs: () => string[] } {
	const dir = mkdtempSync(path.join(tmpdir(), "r2dev-"));
	const indexes = path.join(dir, "miniflare-R2BucketObject");
	const blobs = path.join(dir, bucket, "blobs");
	mkdirSync(indexes);
	mkdirSync(blobs, { recursive: true });
	new DatabaseSync(path.join(indexes, "metadata.sqlite")).close();

	const index = path.join(indexes, `${indexId(bucket)}.sqlite`);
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

/** An empty temporary folder, as the state's r2/ folder is on a fresh checkout. */
export function emptyState(): string {
	return mkdtempSync(path.join(tmpdir(), "r2dev-"));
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
