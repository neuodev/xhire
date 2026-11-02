/**
 * Reads the candidate's repository out of the tarball `git archive` wrote, in the call's browser and
 * in its agent alike, with no dependency. A tar is 512-byte blocks: each entry is a header block,
 * then its bytes, rounded up to a whole block, and an empty block ends it.
 *
 *   pax_global_header  git's commit id, left out
 *   src/               a folder, left out
 *   src/a.ts           a file, kept
 */

/** A file of the repository, its bytes whole. */
export type RepositoryFile = { path: string; bytes: Uint8Array };

/** How far into a file a NUL byte marks it binary, in bytes, as git itself looks. */
const BINARY_PROBE_BYTES = 8000;

/** Whether a file is binary: a NUL byte in its first BINARY_PROBE_BYTES, as text never holds. */
export function isBinary(bytes: Uint8Array): boolean {
	return bytes.subarray(0, BINARY_PROBE_BYTES).includes(0);
}

/** One entry of the tar: what its header says it is, its path, and its bytes. */
type Entry = { type: string; path: string; bytes: Uint8Array };

/** A tar's block, in bytes. */
const BLOCK = 512;

/** Where each header field sits in its block, as [start, end), in bytes (POSIX ustar). */
const NAME = [0, 100] as const;
const SIZE = [124, 136] as const;
const TYPE = [156, 157] as const;
const PREFIX = [345, 500] as const;

/** The types of an entry that is a file: "0", or nothing in old tars. */
const FILE_TYPES: ReadonlySet<string> = new Set(["0", ""]);

/** The type of a pax header, which holds the next entry's path when it is too long for a header. */
const PAX_HEADER = "x";

/** The radix a header's numbers are written in. */
const OCTAL = 8;

/** Every runtime that reads a tarball has it (browsers, Node), though this package assumes none. */
declare const TextDecoder: new () => { decode(bytes: Uint8Array): string };

const decoder = new TextDecoder();

/** A header's text field, up to its first NUL: "src/a.ts\0\0\0" → "src/a.ts". */
function readField(header: Uint8Array, [start, end]: readonly [number, number]): string {
	const field = header.subarray(start, end);
	const stop = field.indexOf(0);
	return decoder.decode(stop === -1 ? field : field.subarray(0, stop));
}

/** The room an entry's bytes take, in whole blocks: 513 bytes → 1024. */
function roundUpToBlock(size: number): number {
	return Math.ceil(size / BLOCK) * BLOCK;
}

/**
 * A header's path, which it splits between two fields when it is long:
 *   prefix "src/lib", name "a.ts" → "src/lib/a.ts"
 *   prefix "",        name "a.ts" → "a.ts"
 */
function readHeaderPath(header: Uint8Array): string {
	const name = readField(header, NAME);
	const prefix = readField(header, PREFIX);
	if (prefix === "") return name;
	return `${prefix}/${name}`;
}

/**
 * Every entry of the tar, in order, stopping at the empty block that ends it:
 *
 *   512 bytes of header for a 5-byte file
 *   → its bytes are the 5 after the header, and the next header is 512 + 512 = 1024 on
 */
function* listEntries(tarball: Uint8Array): Generator<Entry> {
	for (let at = 0; at + BLOCK <= tarball.length; ) {
		const header = tarball.subarray(at, at + BLOCK);
		const path = readHeaderPath(header);
		if (path === "") return;
		const size = Number.parseInt(readField(header, SIZE).trim(), OCTAL);
		const start = at + BLOCK;
		yield {
			type: readField(header, TYPE),
			path,
			bytes: tarball.subarray(start, start + size),
		};
		at = start + roundUpToBlock(size);
	}
}

/**
 * The path in a pax header's records, each "<length> <key>=<value>\n", the length counting the whole
 * record in bytes; null with none, as a header may say other things:
 *   "21 path=src/long.ts\n" → "src/long.ts"
 *   "11 size=12\n"          → null
 */
function readPaxPath(records: Uint8Array): string | null {
	let at = 0;
	while (at < records.length) {
		const space = records.indexOf(" ".charCodeAt(0), at);
		const length = Number(decoder.decode(records.subarray(at, space)));
		const record = decoder.decode(records.subarray(space + 1, at + length - 1));
		if (record.startsWith("path=")) return record.slice("path=".length);
		at += length;
	}
	return null;
}

/**
 * Every file in the tarball, in its order, leaving out folders, links and git's global header. A pax
 * header gives the next entry its path, as `git archive` writes one for a path too long for a header:
 *
 *   x (path=long/…/a.ts), then 0 (cut)  → the file long/…/a.ts
 *   5 (src/), then 0 (src/a.ts)         → the file src/a.ts
 */
export function readTarball(tarball: Uint8Array): RepositoryFile[] {
	const files: RepositoryFile[] = [];
	let paxPath: string | null = null;
	for (const entry of listEntries(tarball)) {
		if (entry.type === PAX_HEADER) {
			paxPath = readPaxPath(entry.bytes);
			continue;
		}
		if (FILE_TYPES.has(entry.type)) files.push({ path: paxPath ?? entry.path, bytes: entry.bytes });
		paxPath = null;
	}
	return files;
}
