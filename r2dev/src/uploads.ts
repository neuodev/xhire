import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";

import { BAD_REQUEST, NOT_FOUND, S3Error } from "@/errors";
import { writeChunks } from "@/files";

/**
 * Multipart uploads in progress. A client uploading a large file (a recording's video) starts
 * an upload, sends it in numbered parts, possibly out of order or several at once, then
 * completes it by listing the parts in order. Each part is kept as a file, <dir>/<upload id>/
 * <part number>, until completion reads them back as one stream; aborting drops them.
 *
 *   const uploads = new Uploads("/tmp/r2dev-uploads");
 *   const id = await uploads.create({ key: "recordings/…/camera.webm", contentType: "video/webm" });
 *   await uploads.part({ id, number: 2, chunks: chunks(" world") });   // "5d41…" (its ETag)
 *   await uploads.part({ id, number: 1, chunks: chunks("hello") });
 *   uploads.complete({ id, numbers: [1, 2] })   // its key, content type, and "hello world"
 *
 * Uploads are kept in memory, so restarting r2dev drops those in flight: a local recording can
 * afford that.
 */

/** An upload in progress: the object it will become, and the part numbers received so far. */
type Upload = { key: string; contentType: string | null; parts: Set<number> };

/** A completed upload: the object to store, its bytes read from the parts in order. */
export type Completed = {
	key: string;
	contentType: string | null;
	chunks: AsyncIterable<Uint8Array>;
};

export class Uploads {
	/** The uploads in progress, by id. */
	private readonly uploads = new Map<string, Upload>();

	/** @param dir the scratch folder the parts are kept in. */
	constructor(private readonly dir: string) {}

	/** The folder of one upload's parts. */
	private folder(id: string): string {
		return path.join(this.dir, id);
	}

	/** The upload, or S3's NoSuchUpload when it never started, or is already over. */
	private upload(id: string): Upload {
		const upload = this.uploads.get(id);
		if (upload === undefined)
			throw new S3Error({
				status: NOT_FOUND,
				code: "NoSuchUpload",
				message: `No upload ${id} is in progress`,
			});
		return upload;
	}

	/** Starts an upload of the object, and returns its id. */
	async create({ key, contentType }: { key: string; contentType: string | null }): Promise<string> {
		const id = randomUUID();
		await mkdir(this.folder(id), { recursive: true });
		this.uploads.set(id, { key, contentType, parts: new Set() });
		return id;
	}

	/** Keeps one part, replacing an earlier one with the same number, and returns its ETag. */
	async part({
		id,
		number,
		chunks,
	}: {
		id: string;
		number: number;
		chunks: AsyncIterable<Uint8Array>;
	}): Promise<string> {
		const upload = this.upload(id);
		const file = path.join(this.folder(id), String(number));
		const { etag } = await writeChunks({ file, chunks });
		upload.parts.add(number);
		return etag;
	}

	/**
	 * Ends the upload, and returns its object, read from the parts in the order listed:
	 * numbers [1, 2] over parts "hello" and " world" give "hello world". The parts are removed
	 * once read to the end. A part listed but never received is S3's InvalidPart: [1, 3] when
	 * only 1 and 2 arrived.
	 */
	complete({ id, numbers }: { id: string; numbers: number[] }): Completed {
		const { key, contentType, parts } = this.upload(id);
		const missing = numbers.find((number) => !parts.has(number));
		if (missing !== undefined)
			throw new S3Error({
				status: BAD_REQUEST,
				code: "InvalidPart",
				message: `Part ${missing} of upload ${id} never arrived`,
			});
		this.uploads.delete(id);
		return { key, contentType, chunks: this.read(id, numbers) };
	}

	/** The parts' bytes, one part after the other, then removes the upload's folder. */
	private async *read(id: string, numbers: number[]): AsyncGenerator<Uint8Array> {
		for (const number of numbers)
			yield* createReadStream(path.join(this.folder(id), String(number)));
		await rm(this.folder(id), { recursive: true, force: true });
	}

	/** Drops the upload and its parts. */
	async abort(id: string): Promise<void> {
		this.upload(id);
		this.uploads.delete(id);
		await rm(this.folder(id), { recursive: true, force: true });
	}
}
