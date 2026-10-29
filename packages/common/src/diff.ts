import { diffArrays } from "diff";

/**
 * What changed between two versions of a text, line by line, as a code review shows it: the
 * changed lines, removed and added, each run of them with the few unchanged lines around it.
 * Our agent's tools return one for every text they change (a job's description, an
 * assessment's brief), for the model to check what it did and for the page to show it.
 */

/** One line of a diff: unchanged, removed from the old text, or added in the new. */
export type DiffLine = { kind: "same" | "removed" | "added"; text: string };

/** A run of changed lines and the unchanged lines around it, in order. */
export type Hunk = DiffLine[];

/** How many unchanged lines a hunk shows before and after its changes. */
export const DIFF_CONTEXT_LINES = 2;

/**
 * The text's lines; an empty text has none, so a field written for the first time diffs as
 * every line added, with no blank line removed.
 *   "" → [];  "a" → ["a"];  "a\n\nb" → ["a", "", "b"]
 */
function linesOf(text: string): string[] {
	if (text === "") return [];
	return text.split("\n");
}

/**
 * Every line of both texts, in order: the ones they share as "same", the rest as removed or
 * added, the fewest such (a longest common subsequence of lines).
 *   "a\nb\nc", "a\nB\nc" → same a, removed b, added B, same c
 */
export function diffLines(before: string, after: string): DiffLine[] {
	return diffArrays(linesOf(before), linesOf(after)).flatMap((change) =>
		change.value.map((text): DiffLine => ({ kind: kindOf(change), text })),
	);
}

/** The kind of a change's lines, as diffArrays marks them. */
function kindOf(change: { added: boolean; removed: boolean }): DiffLine["kind"] {
	if (change.added) return "added";
	if (change.removed) return "removed";
	return "same";
}

/**
 * The diff's lines worth showing, in hunks: each changed line, and the unchanged ones within
 * `context` lines of one. Changes closer than twice the context share a hunk; an unchanged text
 * has none.
 *   10 lines, line 5 changed, context 2 → one hunk of lines 3 to 7
 *   lines 2 and 9 changed, context 2    → hunks of lines 1 to 4, and 7 to 10
 */
export function hunksOf(lines: DiffLine[], context: number = DIFF_CONTEXT_LINES): Hunk[] {
	const changed = lines.flatMap((line, at) => (line.kind === "same" ? [] : [at]));

	/** Whether the line at `at` is shown: it changed, or is near enough a change. */
	const shown = (at: number) => changed.some((change) => Math.abs(change - at) <= context);

	/**
	 * Shown lines, grouped where they follow one another: a line whose previous one was shown
	 * joins its hunk, any other starts the next.
	 *   shown at 2, 3, 4, then 7, 8 → [[2, 3, 4], [7, 8]]
	 */
	return lines.reduce<Hunk[]>((hunks, line, at) => {
		if (!shown(at)) return hunks;
		const last = hunks.at(-1);
		if (last === undefined || !shown(at - 1)) hunks.push([line]);
		else last.push(line);
		return hunks;
	}, []);
}

/**
 * What changed from one text to the other, in hunks (see hunksOf); none when they are the same.
 *   "Limit to 10 a second.", "Limit to 20 a second."
 *   → [[removed "Limit to 10 a second.", added "Limit to 20 a second."]]
 */
export function textDiff(before: string, after: string): Hunk[] {
	return hunksOf(diffLines(before, after));
}
