import { gunzipSync } from "node:zlib";

/**
 * Reading a .tar.gz in tests, as `git archive` writes it: 512-byte blocks, each file a header, then
 * its contents padded to a whole block. Git's first entry is a global header holding the commit's id,
 * no file, so only regular files are read.
 *
 *   readTarball(bytes) → { "README.md": "# Limiter", "src/index.ts": "…" }
 */

/** The size of a tar block, in bytes. */
const BLOCK_BYTES = 512;

/** A header's file name: its offset and most bytes. */
const NAME_AT = 0;
const NAME_BYTES = 100;

/** A header's size, in octal: its offset and most bytes. */
const SIZE_AT = 124;
const SIZE_BYTES = 12;

/** A header's type: its offset; "0" is a regular file. */
const TYPE_AT = 156;
const REGULAR_FILE = "0";

/** Octal's base, which a header writes sizes in. */
const OCTAL = 8;

/**
 * A header's text field, up to the NUL that ends it:
 *   "README.md\0\0\0" → "README.md"
 */
function readField(block: Buffer, at: number, bytes: number): string {
	return block.toString("utf8", at, at + bytes).replace(/\0.*$/su, "");
}

/**
 * The whole blocks a file's contents take:
 *   0 bytes → 0;  9 bytes → 512;  512 bytes → 512;  513 bytes → 1,024
 */
function padToBlocks(bytes: number): number {
	return Math.ceil(bytes / BLOCK_BYTES) * BLOCK_BYTES;
}

/** The regular files of a .tar.gz, by path, as text. An empty name is the archive's end. */
export function readTarball(bytes: Uint8Array): Record<string, string> {
	const tar = gunzipSync(bytes);
	const files: Record<string, string> = {};
	let at = 0;
	while (at + BLOCK_BYTES <= tar.length) {
		const name = readField(tar, at + NAME_AT, NAME_BYTES);
		if (name === "") break;
		const size = Number.parseInt(readField(tar, at + SIZE_AT, SIZE_BYTES), OCTAL);
		const start = at + BLOCK_BYTES;
		if (readField(tar, at + TYPE_AT, 1) === REGULAR_FILE)
			files[name] = tar.toString("utf8", start, start + size);
		at = start + padToBlocks(size);
	}
	return files;
}
