import { diffArrays, diffWordsWithSpace } from "diff";

/**
 * What changed between two versions of a text, line by line, as a code review shows it: the
 * changed lines, removed and added, each run of them with the few unchanged lines around it;
 * and inside a changed line that has a counterpart, the words that changed. Our agent's tools
 * keep one for every text they change (a job's description, an assessment's brief), for the
 * page to show what they did.
 */

/** A piece of a changed line: its text, and whether it is what changed (the rest is kept). */
export type DiffPart = { text: string; changed: boolean };

/**
 * One line of a diff: unchanged, removed from the old text, or added in the new. A changed line
 * paired with one of the other kind (see withWords) has `parts`, its text in pieces, the words
 * that changed marked: a paragraph with two words edited shows those two words, not the whole of
 * it as changed. A line with no counterpart has none: all of it changed.
 */
export type DiffLine = { kind: "same" | "removed" | "added"; text: string; parts?: DiffPart[] };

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
 * The diff's lines with the words that changed marked in each changed line that has a
 * counterpart. A run of changed lines (diffLines gives a run's removed lines before its added
 * ones) pairs its removed and added lines in order, the first with the first: each pair is
 * compared word by word (wordsOf). Lines left over, when a run removes more than it adds or the
 * other way round, keep no parts.
 * Punctuation is a piece apart from the words beside it, so making words bold marks only the
 * stars:
 *   removed "around five years of", added "around **five years** of"
 *   → removed parts ["around ", "five years", " of"], none changed;
 *     added parts ["around ", "**" changed, "five years", "**" changed, " of"]
 */
export function withWords(lines: DiffLine[]): DiffLine[] {
	return runsOf(lines).flatMap((run) => {
		const removed = run.filter((line) => line.kind === "removed");
		const added = run.filter((line) => line.kind === "added");
		if (removed.length === 0 || added.length === 0) return run;

		/** Each pair's words, by the place of its lines in their kind's list. */
		const words = removed.map((line, at) => {
			const partner = added.at(at);
			if (partner === undefined) return null;
			return wordsOf(line.text, partner.text);
		});
		return [
			...removed.map((line, at) => withParts(line, words.at(at)?.removed)),
			...added.map((line, at) => withParts(line, words.at(at)?.added)),
		];
	});
}

/**
 * The diff's lines in runs: each unchanged line a run of its own, each stretch of changed lines
 * one run.
 *   same a, removed b, added B, added C, same d → [[a], [b, B, C], [d]]
 */
function runsOf(lines: DiffLine[]): DiffLine[][] {
	return lines.reduce<DiffLine[][]>((runs, line) => {
		const last = runs.at(-1);
		const lastLine = last?.at(-1);
		const continues = line.kind !== "same" && lastLine !== undefined && lastLine.kind !== "same";
		if (last === undefined || !continues) runs.push([line]);
		else last.push(line);
		return runs;
	}, []);
}

/**
 * Two lines compared word by word, spaces kept: the old line's pieces, those it lost marked
 * changed, and the new line's, those it gained marked changed. Words they share are in both.
 *   "Limit to 10 a second", "Limit to 20 a second"
 *   → removed ["Limit to ", "10" changed, " a second"], added ["Limit to ", "20" changed, " a second"]
 */
function wordsOf(before: string, after: string): { removed: DiffPart[]; added: DiffPart[] } {
	const changes = diffWordsWithSpace(before, after);
	return {
		removed: changes
			.filter((change) => !change.added)
			.map((change) => ({ text: change.value, changed: change.removed })),
		added: changes
			.filter((change) => !change.removed)
			.map((change) => ({ text: change.value, changed: change.added })),
	};
}

/** The line with its parts, when it has a counterpart to have them from; else as it is. */
function withParts(line: DiffLine, parts: DiffPart[] | undefined): DiffLine {
	if (parts === undefined) return line;
	return { ...line, parts };
}

/**
 * What changed from one text to the other, in hunks (see hunksOf), the words that changed marked
 * in each changed line with a counterpart (withWords); none when the texts are the same.
 *   "Limit to 10 a second.", "Limit to 20 a second."
 *   → [[removed "Limit to 10 a second." (10 changed), added "Limit to 20 a second." (20 changed)]]
 */
export function textDiff(before: string, after: string): Hunk[] {
	return hunksOf(withWords(diffLines(before, after)));
}
