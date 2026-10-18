import { ByteReader } from "@/reader";

/**
 * The AWS SDKs' aws-chunked upload encoding, undone. An SDK that streams a body without hashing
 * it first (and every recent one, which adds a CRC checksum at the end) sends it in chunks:
 * each one a line with its size in hex, optionally signed, then that many bytes and a line
 * break. A chunk of size 0 ends the body, followed by trailing headers and a blank line.
 *
 *   5;chunk-signature=ab12…\r\n        a chunk of 5 bytes…
 *   hello\r\n                          …"hello"
 *   0;chunk-signature=cd34…\r\n        the end
 *   x-amz-checksum-crc32:NhCmhg==\r\n  a trailing header
 *   \r\n
 *
 * decodes to "hello". Signatures and checksums are not checked: r2dev serves the local stack.
 */

/** Chunk sizes are written in hex. */
const HEX = 16;

/** The prefix of x-amz-content-sha256 for a streamed body: STREAMING-UNSIGNED-PAYLOAD-TRAILER. */
const STREAMING = "STREAMING-";

/**
 * Whether a request's body is aws-chunked, from its Content-Encoding and x-amz-content-sha256
 * headers, when it has them:
 *   { contentEncoding: "aws-chunked" }                                   → true
 *   { contentEncoding: "gzip, aws-chunked" }                             → true
 *   { contentSha256: "STREAMING-UNSIGNED-PAYLOAD-TRAILER" }              → true
 *   { contentEncoding: "gzip", contentSha256: "UNSIGNED-PAYLOAD" }       → false
 *   {}                                                                   → false
 */
export function isChunked({
	contentEncoding,
	contentSha256,
}: {
	contentEncoding?: string;
	contentSha256?: string;
}): boolean {
	const encodings = contentEncoding?.split(",").map((encoding) => encoding.trim());
	return (
		encodings?.includes("aws-chunked") === true || contentSha256?.startsWith(STREAMING) === true
	);
}

/**
 * A chunk's size, from its line, the signature after ";" left out:
 *   "5;chunk-signature=ab12" → 5
 *   "1a"                     → 26
 *   "0"                      → 0 (the last chunk)
 *   "hello"                  → fails
 */
export function chunkSize(line: string): number {
	const hex = line.split(";").at(0)?.trim();
	if (hex === undefined || !/^[0-9a-f]+$/iu.test(hex))
		throw new Error(`Not an aws-chunked size line: ${JSON.stringify(line)}`);
	return Number.parseInt(hex, HEX);
}

/**
 * The body's bytes, out of its chunks, passed on as they arrive. A chunk whose bytes run past
 * its size, or a body that ends before its last chunk, fails:
 *   "3\r\nabc\r\n0\r\n\r\n"   → "abc"
 *   "3\r\nabcd\r\n0\r\n\r\n"  → fails: the chunk runs past its 3 bytes
 *   "5\r\nhel"                → yields "hel", then fails 2 bytes short
 */
export async function* decodeChunked(
	source: AsyncIterable<Uint8Array>,
): AsyncGenerator<Uint8Array> {
	const reader = new ByteReader(source);
	while (true) {
		const size = chunkSize(await reader.line());
		if (size === 0) break;
		yield* reader.bytes(size);
		const rest = await reader.line();
		if (rest !== "") throw new Error(`An aws-chunked chunk runs past its ${size} bytes`);
	}
	// The trailing headers (a checksum) and the blank line after them: nothing r2dev needs.
	await reader.skipRest();
}
