import { FILE_OVERHEAD_CHARACTERS, STATE_CHARACTERS } from "@/assessment/criteria";
import { MAX_SAMPLE_BYTES } from "@/github/criteria";
import {
	isManifest,
	isOwn,
	isReadme,
	isSecret,
	isSource,
	isTest,
	shallowFirst,
	type TreeFile,
} from "@/github/tree";

/**
 * Fitting a submission's files into what Clef reads, from the tree alone, so only the files
 * chosen are read: which may be read, in what order, and how many the window holds. A file
 * costs its size in bytes, never less than its length in characters, so the files chosen always
 * fit. Pure: the same tree always gives the same choice.
 */

/** A submission's files: those to read, and how many were left out. */
export type Packed<T extends TreeFile> = { read: T[]; unread: number };

/**
 * The files whose text may be read: the candidate's own, at most MAX_SAMPLE_BYTES, and never one
 * that looks like a committed secret.
 */
export function readable<T extends TreeFile>(files: readonly T[]): T[] {
	return files.filter(
		({ path, bytes }) => isOwn(path) && !isSecret(path) && bytes <= MAX_SAMPLE_BYTES,
	);
}

/**
 * The characters left for the files once the instructions, rubric and tree are in:
 *   instructions 3,000 + rubric 2,000 + tree 6,000 → 140,000 − 11,000 = 129,000
 */
export function fileCharacters({
	instructions,
	rubric,
	paths,
}: {
	instructions: string | null;
	rubric: readonly string[];
	paths: readonly string[];
}): number {
	const texts = instructions === null ? [...rubric, ...paths] : [instructions, ...rubric, ...paths];
	return STATE_CHARACTERS - texts.reduce((total, text) => total + text.length, 0);
}

/** A file's place in the reading order: README, manifests, source, tests, then the rest. */
function rank(path: string): number {
	if (isReadme(path)) return 0;
	if (isManifest(path)) return 1;
	if (isSource(path) && !isTest(path)) return 2;
	if (isTest(path)) return 3;
	return 4;
}

/**
 * The files to read, in rank order, the shallowest first within a rank, as many whole as
 * `characters` holds, each costing its path, size and FILE_OVERHEAD_CHARACTERS. One too large
 * for what is left is left out, and a smaller one after it may still fit:
 *   in 10,000: README.md 9 + 1,991 + 15, src/db.ts 9 + 3,000 + 15 → 5,039, both read;
 *   src/index.ts 12 + 9,000 + 15 > 4,961 left → left out
 */
export function pack<T extends TreeFile>(files: readonly T[], characters: number): Packed<T> {
	const ordered = files.toSorted(
		(a, b) => rank(a.path) - rank(b.path) || shallowFirst(a.path, b.path),
	);
	const read: T[] = [];
	let left = characters;
	for (const file of ordered) {
		const cost = file.path.length + file.bytes + FILE_OVERHEAD_CHARACTERS;
		if (cost > left) continue;
		read.push(file);
		left -= cost;
	}
	return { read, unread: files.length - read.length };
}
