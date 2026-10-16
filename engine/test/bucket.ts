import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

/**
 * A local R2 bucket in a fresh temporary folder, laid out as Miniflare keeps one under web's
 * .wrangler/state/v3/r2 (see clients/r2.ts): an index of keys to blobs, and the blobs. `put`
 * stores an object as `pnpm web dev` would.
 *
 *   const { dir, put } = localBucket("xhire");
 *   put("cvs/user_2Z…/cv.pdf", pdf({ pages: [["Sara Ahmed"]] }));
 */
export function localBucket(bucket: string): {
	dir: string;
	put: (key: string, bytes: Uint8Array) => void;
} {
	const dir = mkdtempSync(path.join(tmpdir(), "r2-"));
	const objects = path.join(dir, "miniflare-R2BucketObject");
	const blobs = path.join(dir, bucket, "blobs");
	mkdirSync(objects);
	mkdirSync(blobs, { recursive: true });
	// Miniflare's own bookkeeping, which holds no objects, sits next to the bucket's index.
	new DatabaseSync(path.join(objects, "metadata.sqlite")).close();

	const index = new DatabaseSync(path.join(objects, `${crypto.randomUUID()}.sqlite`));
	index.exec(
		"CREATE TABLE _mf_objects (key TEXT PRIMARY KEY, blob_id TEXT, size INTEGER NOT NULL)",
	);
	const insert = index.prepare("INSERT INTO _mf_objects (key, blob_id, size) VALUES (?, ?, ?)");

	const put = (key: string, bytes: Uint8Array) => {
		const blobId = crypto.randomUUID();
		writeFileSync(path.join(blobs, blobId), bytes);
		insert.run(key, blobId, bytes.byteLength);
	};
	return { dir, put };
}
