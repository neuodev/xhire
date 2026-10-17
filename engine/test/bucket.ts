import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { z } from "zod";

/**
 * A local R2 bucket in a fresh temporary folder, laid out as Miniflare keeps one under web's
 * .wrangler/state/v3/r2 (see clients/r2.ts): an index of keys to blobs, with Miniflare's
 * columns, and the blobs. `put` stores an object as `pnpm web dev` would; `text` reads one back
 * as text, such as a prompt the engine stored.
 *
 *   const { dir, put, text } = localBucket("xhire");
 *   put("cvs/user_2Z…/cv.pdf", pdf({ pages: [["Sara Ahmed"]] }));
 *   text("prompts/0b6f…/cv.txt")   // "# Job …", or null
 */
export function localBucket(bucket: string): {
	dir: string;
	put: (key: string, bytes: Uint8Array) => void;
	text: (key: string) => string | null;
} {
	const dir = mkdtempSync(path.join(tmpdir(), "r2-"));
	const objects = path.join(dir, "miniflare-R2BucketObject");
	const blobs = path.join(dir, bucket, "blobs");
	mkdirSync(objects);
	mkdirSync(blobs, { recursive: true });
	// Miniflare's own bookkeeping, which holds no objects, sits next to the bucket's index.
	new DatabaseSync(path.join(objects, "metadata.sqlite")).close();

	const file = path.join(objects, `${crypto.randomUUID()}.sqlite`);
	const index = new DatabaseSync(file);
	index.exec(`CREATE TABLE _mf_objects (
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
	index.close();

	const put = (key: string, bytes: Uint8Array) => {
		const blobId = crypto.randomUUID();
		writeFileSync(path.join(blobs, blobId), bytes);
		const writing = new DatabaseSync(file);
		writing
			.prepare("INSERT INTO _mf_objects VALUES (?, ?, 'v1', ?, 'etag', 0, '{}', '{}', '{}')")
			.run(key, blobId, bytes.byteLength);
		writing.close();
	};

	const text = (key: string) => {
		const reading = new DatabaseSync(file, { readOnly: true });
		const row = reading.prepare("SELECT blob_id FROM _mf_objects WHERE key = ?").get(key);
		reading.close();
		if (row === undefined) return null;
		const { blob_id } = z.strictObject({ blob_id: z.string() }).parse(row);
		return readFileSync(path.join(blobs, blob_id), "utf8");
	};

	return { dir, put, text };
}
