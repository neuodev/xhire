import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { pipeline } from "node:stream/promises";

/**
 * What a file written from a stream holds: the MD5 of its bytes in hex, which S3 gives as an
 * object's (or a part's) ETag, and its size in bytes.
 */
export type Written = { etag: string; size: number };

/**
 * Streams the chunks into a new file, measuring them on the way, so a large upload never sits
 * in memory whole:
 *   await writeChunks({ file: "/tmp/a", chunks: chunks("hel", "lo") })
 *   → { etag: "5d41402abc4b2a76b9719d911017c592", size: 5 }   (MD5 and length of "hello")
 */
export async function writeChunks({
	file,
	chunks,
}: {
	file: string;
	chunks: AsyncIterable<Uint8Array>;
}): Promise<Written> {
	const md5 = createHash("md5");
	let size = 0;
	/** Passes each chunk on, after adding it to the hash and the size. */
	async function* measure(source: AsyncIterable<Uint8Array>): AsyncGenerator<Uint8Array> {
		for await (const chunk of source) {
			md5.update(chunk);
			size += chunk.byteLength;
			yield chunk;
		}
	}
	await pipeline(chunks, measure, createWriteStream(file));
	return { etag: md5.digest("hex"), size };
}
