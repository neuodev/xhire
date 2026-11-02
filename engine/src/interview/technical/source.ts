import { FILE_OVERHEAD_CHARACTERS } from "@/assessment/criteria";
import { keepWhatFits, orderForReading, readable } from "@/assessment/pack";
import type { Repository } from "@/assessment/repository";
import type { FileText } from "@/github/repository";

/**
 * What Sonnet reads of a repository to plan the assessment review: its HEAD, filtered, each file
 * whole and each line numbered, so the plan can point at lines our code can then check.
 */

/**
 * The most of a repository Sonnet reads, in characters, line numbers counted: 2,000,000 / 2.3 =
 * 869,565 tokens at the fewest characters a token we count (github/criteria.ts), leaving some
 * 130,000 of its 1M-token window for the prompt, the job, the instructions and the answer.
 */
export const SOURCE_CHARACTERS = 2_000_000;

/** How wide a line's number is padded: with " | " after it, 7 characters a line. */
const LINE_NUMBER_WIDTH = 4;

/**
 * A text's lines, as an editor numbers them, a last newline ending the last line and starting no
 * other, whichever newline it uses:
 *   "a\nb\n"  → ["a", "b"]
 *   "a\r\nb"  → ["a", "b"]
 *   ""        → []
 */
export function splitLines(text: string): string[] {
	const lines = text.split(/\r?\n/u);
	if (lines.at(-1) === "") return lines.slice(0, -1);
	return lines;
}

/**
 * The text, each line numbered from 1, as Sonnet reads it:
 *   "a\nb\n" → "   1 | a\n   2 | b"
 */
export function numberLines(text: string): string {
	return splitLines(text)
		.map((line, index) => `${String(index + 1).padStart(LINE_NUMBER_WIDTH)} | ${line}`)
		.join("\n");
}

/**
 * The files that fit in SOURCE_CHARACTERS, each costing its path, its numbered text and what its
 * section adds around them: src/a.ts of two 10-character lines costs 8 + (17 + 1 + 17) + 15 = 58.
 */
function keepFilesThatFit(files: readonly FileText[]): FileText[] {
	return keepWhatFits({
		items: files,
		cost: ({ path, text }) => path.length + numberLines(text).length + FILE_OVERHEAD_CHARACTERS,
		limit: SOURCE_CHARACTERS,
	});
}

/**
 * The repository's files Sonnet reads: the readable ones, in reading order, tests and the rest
 * going first when they do not all fit. Sizes are read from the tree, so a repository far over the
 * limit is not read whole only to be cut; the numbered text is then measured exactly.
 */
export async function readPlanFiles(repository: Repository): Promise<FileText[]> {
	const entries = await repository.tree();
	const chosen = keepWhatFits({
		items: orderForReading(readable(entries)),
		cost: ({ bytes }) => bytes,
		limit: SOURCE_CHARACTERS,
	});
	return keepFilesThatFit(await repository.texts(chosen));
}
