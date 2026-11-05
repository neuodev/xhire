import { FILE_CHARACTERS, FILE_OVERHEAD_CHARACTERS } from "@/assessment/criteria";
import { MAX_SAMPLE_BYTES } from "@/github/criteria";
import type { FileText } from "@/github/repository";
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
import { truncateText } from "@/shared/text";

/**
 * Fitting a submission's files into what a model reads, from the tree alone, so only the files
 * chosen are read: which may be read, in what order, and how many the window holds. For Clef, a
 * file costs its size in bytes, never less than its length in characters, up to FILE_CHARACTERS,
 * where it is cut once read (cutFile), so the files chosen always fit. Pure: the same tree always
 * gives the same choice.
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

/** A file's place in the reading order: README, manifests, source, tests, then the rest. */
function rank(path: string): number {
	if (isReadme(path)) return 0;
	if (isManifest(path)) return 1;
	if (isSource(path) && !isTest(path)) return 2;
	if (isTest(path)) return 3;
	return 4;
}

/**
 * The files in reading order, the shallowest first within a rank:
 *   [docs/design.md, src/api/refunds.ts, src/index.ts, README.md]
 *   → [README.md, src/index.ts, src/api/refunds.ts, docs/design.md]
 */
export function orderForReading<T extends TreeFile>(files: readonly T[]): T[] {
	return files.toSorted((a, b) => rank(a.path) - rank(b.path) || shallowFirst(a.path, b.path));
}

/**
 * The items that fit in `limit`, in order. One too large for what is left is left out, and a
 * smaller one after it may still fit:
 *   costs 6, 5, 3 in 10 → 6 and 3: 5 > 10 − 6 = 4 left, and 3 ≤ 4
 */
export function keepWhatFits<T>({
	items,
	cost,
	limit,
}: {
	items: readonly T[];
	cost: (item: T) => number;
	limit: number;
}): T[] {
	const kept: T[] = [];
	let left = limit;
	for (const item of items) {
		const price = cost(item);
		if (price > left) continue;
		kept.push(item);
		left -= price;
	}
	return kept;
}

/**
 * The files to read, in rank order, the shallowest first within a rank, as many as `characters`
 * holds, each costing its path, its size up to FILE_CHARACTERS, and FILE_OVERHEAD_CHARACTERS:
 *   in 10,000: README.md 9 + 1,991 + 15, src/db.ts 9 + 3,000 + 15 → 5,039, both read;
 *   src/index.ts 12 + 9,000 + 15 > 4,961 left → left out
 *   a 45,000-byte src/api.ts costs 10 + 20,000 + 15 = 20,025
 */
export function pack<T extends TreeFile>(files: readonly T[], characters: number): Packed<T> {
	const read = keepWhatFits({
		items: orderForReading(files),
		cost: ({ path, bytes }) =>
			path.length + Math.min(bytes, FILE_CHARACTERS) + FILE_OVERHEAD_CHARACTERS,
		limit: characters,
	});
	return { read, unread: files.length - read.length };
}

/** A file read, its text cut at FILE_CHARACTERS, as pack counted it. */
export function cutFile(file: FileText): FileText {
	return { ...file, text: truncateText({ text: file.text, max: FILE_CHARACTERS }) };
}
