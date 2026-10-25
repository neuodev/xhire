import type { Code, RootContent } from "mdast";
import remarkParse from "remark-parse";
import { unified } from "unified";

import { languageOf } from "@/editor/code";

/** The cookie a recruiter's pick of language is kept in, so every solution opens in it. */
export const LANGUAGE_COOKIE = "solution-language";

/** The language a solution opens in until one is picked. */
export const DEFAULT_LANGUAGE = "python";

/** A solution in one language: its Markdown, that language, and every language it is written in. */
export type Solution = { markdown: string; language: string | null; languages: string[] };

const parser = unified().use(remarkParse);

/** A block's language as we name it ("py" → "python"); null for none we know. */
function idOf(block: Code): string | null {
	const language = languageOf(block.lang);
	return language === null ? null : language.id;
}

/** The solution's approaches written in several languages: its runs of code blocks back to back. */
function runs(blocks: readonly RootContent[]): Code[][] {
	const all: Code[][] = [];
	blocks.forEach((block, index) => {
		if (block.type !== "code") return;
		const run = all.at(-1);
		if (run !== undefined && blocks.at(index - 1) === run.at(-1)) run.push(block);
		else all.push([block]);
	});
	return all.filter((run) => run.length > 1);
}

/** The run's block in the language, else its first: what the run shows. */
function shownIn(run: Code[], language: string | null): Code | undefined {
	return run.find((block) => idOf(block) === language) ?? run.at(0);
}

/** The text without the blocks, cut out where the parser found them. */
function without(markdown: string, blocks: readonly Code[]): string {
	const ranges = blocks.flatMap(({ position }) => {
		const start = position?.start.offset;
		const end = position?.end.offset;
		return start === undefined || end === undefined ? [] : [{ start, end }];
	});
	return ranges
		.toSorted((a, b) => b.start - a.start)
		.reduce((text, { start, end }) => text.slice(0, start) + text.slice(end), markdown);
}

/**
 * The solution with each approach in one language: `wanted` when the solution has it, else its
 * first. A run without that language shows its own first block.
 *   ```cpp…``` ```python…``` and "python" → the python block alone, languages ["cpp", "python"]
 *   the same and "go" → the cpp block alone, language "cpp"
 */
export function inLanguage(markdown: string, wanted: string): Solution {
	const all = runs(parser.parse(markdown).children);
	const languages = [...new Set(all.flat().map(idOf))].filter((id) => id !== null);
	const language = languages.includes(wanted) ? wanted : (languages.at(0) ?? null);
	const hidden = all.flatMap((run) => {
		const shown = shownIn(run, language);
		return run.filter((block) => block !== shown);
	});
	return { markdown: without(markdown, hidden), language, languages };
}

/** A question's solution in a language (see inLanguage); null for a question without one. */
export function solutionOf({ solution }: { solution: string | null }, language: string) {
	return solution === null ? null : inLanguage(solution, language);
}
