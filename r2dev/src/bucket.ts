import { rm } from "node:fs/promises";
import path from "node:path";

import { type Written, writeChunks } from "@/files";
import type { Listed } from "@/listing";
import {
	blobId,
	blobsDir,
	deleteRow,
	listRows,
	prepareBucket,
	readRow,
	writeRow,
} from "@/miniflare";

/**
 * One bucket in Miniflare's files (miniflare.ts), so web's Worker, the engine and r2dev all see
 * the same objects. Every call first makes sure the bucket exists (prepareBucket), so it works
 * on a fresh checkout, and after the local state is wiped while r2dev runs:
 *
 *   const bucket = new Bucket({ dir: "web/.wrangler/state/v3/r2", name: "xhire" });
 *   await bucket.put({ key: "recordings/0b6f…/audio.ogg", chunks, contentType: "audio/ogg" });
 *   // { etag: "5d41…", size: 482113 }
 *   await bucket.get("recordings/0b6f…/audio.ogg");
 *   // { file: "…/xhire/blobs/9836…", size: 482113, etag: "5d41…", contentType: "audio/ogg" }
 *   await bucket.get("nothing")   // null
 *   await bucket.list("recordings/")   // every object under recordings/, sorted by key
 *   await bucket.delete("recordings/0b6f…/audio.ogg")   // its row, then its blob
 */

/** An object to read: the file holding its bytes, with its size, ETag and content type. */
export type Found = Written & { file: string; contentType: string | null };

export class Bucket {
	/** The state's r2/ folder. */
	private readonly dir: string;
	/** The bucket's name. */
	private readonly name: string;
	/** Where this bucket's blobs are. */
	private readonly blobs: string;

	constructor({ dir, name }: { dir: string; name: string }) {
		this.dir = dir;
		this.name = name;
		this.blobs = blobsDir({ dir, bucket: name });
	}

	/** The bucket's index, created with its blobs folder if either is missing. */
	private index(): Promise<string> {
		return prepareBucket({ dir: this.dir, bucket: this.name });
	}

	/**
	 * Stores the bytes `chunks` yields under the key: first as a new blob, then as the key's row
	 * in the index, so a reader never finds a row without its bytes. A key stored before is
	 * replaced, and its old blob removed.
	 */
	async put({
		key,
		chunks,
		contentType,
	}: {
		key: string;
		chunks: AsyncIterable<Uint8Array>;
		contentType: string | null;
	}): Promise<Written> {
		const index = await this.index();
		const uploaded = Date.now();
		const blob = blobId(uploaded);
		const written = await writeChunks({ file: path.join(this.blobs, blob), chunks });
		const previous = await readRow({ index, key });
		await writeRow({ index, key, blobId: blob, uploaded, contentType, ...written });
		if (previous?.blobId) await rm(path.join(this.blobs, previous.blobId), { force: true });
		return written;
	}

	/**
	 * The object under the key, or null when the bucket does not hold it. An object Miniflare
	 * stored in parts (a large upload made through web's Worker) has no single blob, and fails.
	 */
	async get(key: string): Promise<Found | null> {
		const row = await readRow({ index: await this.index(), key });
		if (row === null) return null;
		const { blobId: blob, size, etag, contentType } = row;
		if (blob === null)
			throw new Error(`${key} was stored in parts by Miniflare, which r2dev does not read`);
		return { file: path.join(this.blobs, blob), size, etag, contentType };
	}

	/**
	 * Removes the object under the key: first its row in the index, then its blob, so a reader
	 * never finds a row without its bytes. A key the bucket does not hold is no error, as in S3.
	 */
	async delete(key: string): Promise<void> {
		const index = await this.index();
		const row = await readRow({ index, key });
		if (row === null) return;
		await deleteRow({ index, key });
		if (row.blobId) await rm(path.join(this.blobs, row.blobId), { force: true });
	}

	/** Every object whose key starts with the prefix, sorted by key; "" lists them all. */
	async list(prefix: string): Promise<Listed[]> {
		return listRows({ index: await this.index(), prefix });
	}
}
