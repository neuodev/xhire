import type { CodeLanguage } from "@xhire/common";

import { truncateText } from "@/shared/text";

/**
 * The coding question's reference solution as Clef reads it beside the candidate's: the best known
 * complexity, which their efficiency is judged against (docs/interview/technical/evaluation.md). A
 * LeetCode solution holds its code in many languages, the longest about 137,000 characters, so only
 * the prose and the code in the candidate's languages are kept, then cut at REFERENCE_CHARACTERS.
 */

/**
 * The most of the reference solution Clef reads, in characters: its approaches and their complexity in
 * a language or two fit, and the coding half's request stays under Clef's 140,000 with the rest of its
 * parts at their limits (docs/interview/technical/evaluation.md).
 */
export const REFERENCE_CHARACTERS = 20_000;

/**
 * A fence that opens or closes a code block, at a line's start: its run of backticks or tildes, then
 * the block's language, as the questions' Markdown names it (scripts/src/leetcode/markdown.ts):
 *
 *   "```python" → run "```", language "python";  "~~~~" → run "~~~~", language ""
 */
const FENCE = /^\s*(`{3,}|~{3,})\s*(\S*)\s*$/;

/** A fence: its run of backticks or tildes, and the language it names, "" for none. */
type Fence = { run: string; language: string };

/** Where reading the solution's lines stands: what is kept so far, and the code block it is in. */
type Reading = {
	/** The lines kept so far, in order. */
	kept: readonly string[];
	/** The code block the reading is in, its fence's run and whether it is kept; null outside one. */
	block: { run: string; keep: boolean } | null;
};

/**
 * The fence the line is, or null for a line that is not one:
 *
 *   "```python" → { run: "```", language: "python" };  "x = 1" → null
 */
function readFence(line: string): Fence | null {
	const match = FENCE.exec(line);
	const run = match?.at(1);
	const language = match?.at(2);
	if (run === undefined || language === undefined) return null;
	return { run, language };
}

/**
 * Whether the line closes the block opened with `run`: a run of the same character, at least as long,
 * with nothing after it:
 *
 *   run "```": "```" → true;  "````" → true;  "~~~" → false;  "```python" → false
 */
function closes(line: string, run: string): boolean {
	const fence = readFence(line);
	if (fence === null) return false;
	return fence.language === "" && fence.run.at(0) === run.at(0) && fence.run.length >= run.length;
}

/**
 * Reads one more line, keeping the prose, code blocks naming no language, and code blocks in one of the
 * candidate's `languages`:
 *
 *   outside a block, "## Approach 2"        → kept
 *   outside a block, "```java", for python  → a block opens, dropped with its lines and its close
 *   outside a block, "```python", for python → a block opens, kept with its lines and its close
 */
function readLine(reading: Reading, line: string, languages: ReadonlySet<string>): Reading {
	const block = reading.block;

	/** Inside a block: kept with it, and the block ends at its closing fence. */
	if (block !== null) {
		const kept = block.keep ? [...reading.kept, line] : reading.kept;
		const closed = closes(line, block.run);
		return { kept, block: closed ? null : block };
	}

	/** Outside a block: a fence opens one, kept by its language; anything else is prose, kept. */
	const fence = readFence(line);
	if (fence === null) return { kept: [...reading.kept, line], block: null };
	const keep = fence.language === "" || languages.has(fence.language);
	return { kept: keep ? [...reading.kept, line] : reading.kept, block: { run: fence.run, keep } };
}

/**
 * The reference solution Clef reads: its prose and the code in the `languages` the candidate wrote in,
 * cut at REFERENCE_CHARACTERS; null when the question has none:
 *
 *   "## Brute force", ```python …```, ```java …```, for python → "## Brute force", ```python …```
 *   a solution of 30,000 characters, all in python → its first 19,999 and an ellipsis
 */
export function readReference({
	solution,
	languages,
}: {
	/** The question's solution, as Markdown; null when it has none. */
	solution: string | null;
	/** The languages the candidate's solutions are in. */
	languages: readonly CodeLanguage[];
}): string | null {
	if (solution === null) return null;
	const wanted = new Set<string>(languages);
	const read = solution
		.split("\n")
		.reduce<Reading>((reading, line) => readLine(reading, line, wanted), {
			kept: [],
			block: null,
		});
	return truncateText({ text: read.kept.join("\n"), max: REFERENCE_CHARACTERS });
}
