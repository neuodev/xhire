import { gzipSync } from "node:zlib";

/** The size of a tar block, in bytes: an entry's header, and the unit its content is padded to. */
const BLOCK_BYTES = 512;

/** Where a tar header holds the entry's size, in octal. */
const SIZE_AT = 124;

/** The digits of a tar header's size. */
const SIZE_DIGITS = 11;

/** Where a tar header holds the entry's type: "0" for a file. */
const TYPE_AT = 156;

/**
 * A tar of these files, path to text, gzipped as the bucket keeps it. An entry is one header block
 * and its text padded to whole blocks:
 *   "one" (3 bytes) → 512 + ⌈3 / 512⌉ × 512 = 1,024 bytes
 */
export function gzippedTar(files: Readonly<Record<string, string>>): Uint8Array<ArrayBuffer> {
	const encoder = new TextEncoder();
	const entries = Object.entries(files).map(([path, text]) => {
		const content = encoder.encode(text);
		const entry = new Uint8Array(
			BLOCK_BYTES + Math.ceil(content.length / BLOCK_BYTES) * BLOCK_BYTES,
		);
		entry.set(encoder.encode(path), 0);
		entry.set(encoder.encode(content.length.toString(8).padStart(SIZE_DIGITS, "0")), SIZE_AT);
		entry.set(encoder.encode("0"), TYPE_AT);
		entry.set(content, BLOCK_BYTES);
		return entry;
	});
	return Uint8Array.from(gzipSync(Buffer.concat(entries)));
}
