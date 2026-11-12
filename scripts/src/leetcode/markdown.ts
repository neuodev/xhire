/**
 * A question's texts as Markdown, as package writes them: its statement from LeetCode's HTML, and
 * each solution from LeetCode's Markdown, tidied of its page parts.
 */
import type { Element, ElementContent, RootContent, Text } from "hast";
import { fromHtml } from "hast-util-from-html";
import { toMdast } from "hast-util-to-mdast";
import { gfmToMarkdown } from "mdast-util-gfm";
import { toMarkdown } from "mdast-util-to-markdown";
import { filter, flatMap, isNonNull, map, mapWithFeedback, pipe, zip } from "remeda";

/** Markdown's name for a code block's language, by LeetCode's, where they differ. */
const FENCE_BY_LANGUAGE: Record<string, string> = {
	python3: "python",
	pythondata: "python",
	golang: "go",
	mysql: "sql",
	mssql: "sql",
	oraclesql: "sql",
	postgresql: "sql",
};

/**
 * A code block's language as we name it, from LeetCode's.
 *   "Python3" → "python";  "pythondata" (pandas) → "python";  "C" → "c";  "golang" → "go"
 */
export function nameFence(language: string): string {
	const name = language.toLowerCase();
	return FENCE_BY_LANGUAGE[name] ?? name;
}

/**
 * Each character's shifted form, by the character, for those Unicode has, the two strings read side
 * by side: ("12", "¹²") → { 1: ¹, 2: ² }.
 */
function pairCharacters(plain: string, shifted: string): Map<string, string> {
	return new Map(Array.from(shifted, (form, index) => [plain.charAt(index), form]));
}

/** Each raised character, by the character Unicode raises: 2 → ², n → ⁿ. */
const SUPERSCRIPT_BY_CHARACTER = pairCharacters(
	"0123456789+-=()abcdefghijklmnoprstuvwxyz",
	"⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖʳˢᵗᵘᵛʷˣʸᶻ",
);

/** Each lowered character, by the character Unicode lowers: 2 → ₂, i → ᵢ. */
const SUBSCRIPT_BY_CHARACTER = pairCharacters(
	"0123456789+-=()aehijklmnoprstuvx",
	"₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓ",
);

/** An ordinal's ending, which stays plain: 5<sup>th</sup> → 5th. */
const ORDINALS = new Set(["st", "nd", "rd", "th"]);

/** The zero-width spaces LeetCode's editor leaves. */
const INVISIBLE = /​/g;

/** Non-breaking spaces, written as plain ones. */
const NO_BREAK = / /g;

/** Bold and italic, which Markdown cannot start or end with a space. */
const MARKS = new Set(["strong", "b", "em", "i"]);

/** A space between words, as a node. */
const SPACE: Text = { type: "text", value: " " };

/** A node's text, its children's joined: <sup><span>4</span></sup> → "4". */
function collectText(node: ElementContent): string {
	if (node.type === "text") return node.value;
	if (node.type === "element") return map(node.children, collectText).join("");
	return "";
}

/** Whether the node shows nothing: blank text, or elements holding only that. */
function isBlank(node: ElementContent): boolean {
	if (node.type === "text") return node.value.trim() === "";
	return node.type === "element" && node.tagName !== "img" && node.children.every(isBlank);
}

/**
 * A `<sup>` or `<sub>` as plain text, which Markdown and code can hold: in Unicode's raised or
 * lowered forms when it has them all, otherwise after `^` or `_`.
 *   10<sup>4</sup> → 10⁴;  2<sup>k+1</sup> → 2ᵏ⁺¹;  5<sup>th</sup> → 5th;  2<sup>q</sup> → 2^q
 *   nums<sub>i</sub> → numsᵢ;  x<sub>left</sub> → x_(left)
 */
function writeShifted(element: Element): string {
	const text = collectText(element).replace(INVISIBLE, "").trim();
	const superscript = element.tagName === "sup";
	if (superscript && ORDINALS.has(text)) return text;

	/** Every character in its shifted form, when Unicode has one for each. */
	const formByCharacter = superscript ? SUPERSCRIPT_BY_CHARACTER : SUBSCRIPT_BY_CHARACTER;
	const characters = Array.from(text);
	if (characters.every((character) => formByCharacter.has(character)))
		return map(characters, (character) => formByCharacter.get(character)).join("");

	/** Otherwise after a mark, a text longer than a character in parentheses. */
	const mark = superscript ? "^" : "_";
	if (characters.length === 1) return `${mark}${text}`;
	return `${mark}(${text})`;
}

/** A number's power typed with a caret: the digits after a digit's ^. */
const CARET_POWER = /(?<=\d)\^(\d+)/g;

/**
 * A text's caret powers raised, as a <sup> is (see writeShifted). Only a number's, so an XOR
 * between names (a ^ b) stays; statements never write one between digits.
 *   10^4 → 10⁴;  2^31 - 1 → 2³¹ - 1;  2^n → 2^n
 */
function raiseCaretPowers(text: string): string {
	return text.replace(CARET_POWER, (_, power: string) =>
		Array.from(power, (digit) => SUPERSCRIPT_BY_CHARACTER.get(digit)).join(""),
	);
}

/**
 * A bold or italic element with the spaces at its ends moved out, around it.
 *   <b>Follow-up: </b>Can → <b>Follow-up:</b> Can → **Follow-up:** Can
 */
function moveSpacesOut(element: Element): ElementContent[] {
	/** Whether its first text starts, and its last text ends, with a space. */
	const first = element.children.at(0);
	const last = element.children.at(-1);
	const before = first?.type === "text" && first.value.trimStart() !== first.value;
	const after = last?.type === "text" && last.value.trimEnd() !== last.value;

	/** Its children, the first text trimmed at its start and the last at its end. */
	const end = element.children.length - 1;
	const children = map(element.children, (child, index) => {
		if (child.type !== "text") return child;
		const value = index === 0 ? child.value.trimStart() : child.value;
		return { ...child, value: index === end ? value.trimEnd() : value };
	});
	return [...(before ? [SPACE] : []), { ...element, children }, ...(after ? [SPACE] : [])];
}

/** Whether the element holds an example's value, which LeetCode shows as code. */
function isExampleValue(element: Element): boolean {
	const className = element.properties.className;
	return Array.isArray(className) && className.includes("example-io");
}

/**
 * LeetCode's HTML, tidied to become Markdown: raised and lowered text written out (see
 * writeShifted), caret powers raised (see raiseCaretPowers), invisible spaces removed, spaces moved
 * out of bold and italic, and an example's values set as code. LeetCode also leaves blank bold
 * around spaces (<b> </b>), which Markdown would write as ****, so it becomes a space.
 */
function tidyNodes(nodes: readonly RootContent[]): ElementContent[] {
	return flatMap(nodes, (node): ElementContent[] => {
		if (node.type === "text") {
			const value = node.value.replace(INVISIBLE, "").replace(NO_BREAK, " ");
			return [{ ...node, value: raiseCaretPowers(value) }];
		}
		if (node.type !== "element") return [];
		if (node.tagName === "sup" || node.tagName === "sub")
			return [{ type: "text", value: writeShifted(node) }];
		const tagName = isExampleValue(node) ? "code" : node.tagName;
		const element = { ...node, tagName, children: tidyNodes(node.children) };
		if (!MARKS.has(tagName)) return [element];
		if (isBlank(element)) return [SPACE];
		return moveSpacesOut(element);
	});
}

/** A statement's HTML as Markdown, lists with dashes, tables included. */
export function convertStatement(html: string): string {
	const tree = fromHtml(html, { fragment: true });
	const markdown = toMdast({ ...tree, children: tidyNodes(tree.children) });
	return toMarkdown(markdown, { bullet: "-", extensions: [gfmToMarkdown()] }).trim();
}

/** A solution's line, and whether it is code: inside a fence, its fences included. */
type Line = { text: string; code: boolean };

/** A line as scanned, and the fence open after it: its run, or null outside one. */
type Scanned = { line: Line; fence: string | null };

/** Where a scan starts: outside any fence. */
const START: Scanned = { line: { text: "", code: false }, fence: null };

/** A fence's run of backticks or tildes, at a line's start: "```python" → "```". */
const FENCE = /^(`{3,}|~{3,})/;

/** A heading's hashes, at a line's start: "## Approach 1" → "##". */
const HASHES = /^#{1,6}(?=\s)/;

/** A rule: three or more dashes, asterisks or underscores. */
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;

/** A line of raw HTML tags only, as LeetCode embeds its video: `<div class="video-container">`. */
const TAGS = /^\s*(<[^>]+>\s*)+(&nbsp;)?\s*$/;

/** A playground's player, which package replaces with its code. */
const PLAYER = "leetcode.com/playground/";

/**
 * The line, after the one before it: code while a fence is open, and a fence's own line code too,
 * an opening one with its language named as we name it (see nameFence). A fence closes on a run of
 * the same character, at least as long, with nothing after it.
 *   outside, "```Python3" → "```python" (code), "```" now open
 *   inside "```", "x = 1"  → "x = 1" (code);  inside "```", "```" → "```" (code), closed
 */
function scanLine(previous: Scanned, text: string): Scanned {
	const trimmed = text.trimStart();
	const run = trimmed.match(FENCE)?.at(0);
	if (run === undefined)
		return { line: { text, code: previous.fence !== null }, fence: previous.fence };
	const after = trimmed.slice(run.length).trim();
	if (previous.fence === null) {
		const indent = text.slice(0, text.length - trimmed.length);
		return { line: { text: `${indent}${run}${nameFence(after)}`, code: true }, fence: run };
	}
	const closes = run.startsWith(previous.fence) && after === "";
	return { line: { text, code: true }, fence: closes ? null : previous.fence };
}

/**
 * The solution's lines, each marked as code or not (see scanLine).
 *   "```Python3\nx = 1\n```" → "```python" (code), "x = 1" (code), "```" (code)
 */
function markCode(markdown: string): Line[] {
	return pipe(
		markdown.split("\n"),
		mapWithFeedback(scanLine, START),
		map((scanned) => scanned.line),
	);
}

/** A heading's level and text, outside code; null for a line that is not one. */
function parseHeading(line: Line): { depth: number; title: string } | null {
	if (line.code) return null;
	const hashes = line.text.match(HASHES)?.at(0);
	if (hashes === undefined) return null;
	return { depth: hashes.length, title: line.text.slice(hashes.length).trim() };
}

/** LeetCode's heading over its video, whose section goes. */
const VIDEO = "video solution";

/** LeetCode's heading over its write-up, which goes, its section kept. */
const ARTICLE = "solution article";

/** Whether no video section is being skipped, before the first line. */
const NOT_SKIPPING: number | null = null;

/**
 * Whether the line is one of LeetCode's page parts: its contents, its write-up's title, raw HTML
 * other than a playground, or a rule. Every rule goes: headings already part the sections, and a
 * `---` written under a sentence as a rule would make it a heading.
 */
function isChrome(line: Line): boolean {
	if (line.code) return false;
	const heading = parseHeading(line);
	if (heading !== null) return heading.title.toLowerCase() === ARTICLE;
	const text = line.text.trim();
	if (text.includes(PLAYER)) return false;
	return RULE.test(text) || text === "[TOC]" || TAGS.test(text);
}

/**
 * The level of the video section being skipped, after the line; null when none is. A heading
 * outside it, or at its level or above, ends it, and a video heading starts one:
 *   null, "## Video Solution" → 2;  2, "### Intro" → 2;  2, "## Approach 1" → null
 */
function updateSkipping(skipping: number | null, line: Line): number | null {
	const heading = parseHeading(line);
	if (heading === null) return skipping;
	if (skipping !== null && heading.depth > skipping) return skipping;
	if (heading.title.toLowerCase() === VIDEO) return heading.depth;
	return null;
}

/** The lines without LeetCode's page parts (see isChrome), nor its video's section. */
function dropChrome(lines: readonly Line[]): Line[] {
	const skippings = mapWithFeedback(lines, updateSkipping, NOT_SKIPPING);
	return pipe(
		zip(lines, skippings),
		filter(([line, skipping]) => skipping === null && !isChrome(line)),
		map(([line]) => line),
	);
}

/** The level a solution's first heading moves to, under the question's own title. */
const TOP_HEADING = 2;

/** The deepest level a solution's heading may sit at. */
const DEEPEST_HEADING = 3;

/**
 * A solution's Markdown, tidied: LeetCode's page parts dropped (see dropChrome), code blocks'
 * languages named as we name them, and headings moved up so the first sits under the question's
 * title, none deeper than DEEPEST_HEADING. Its math (`$$O(n^2)$$`) and code stay as written.
 *   ### Approach 1, #### Algorithm, ##### Note → ## Approach 1, ### Algorithm, ### Note
 *   (the shallowest is 3, so each moves up by 3 − 2 = 1, and 5 − 1 = 4 is held at 3)
 */
export function convertSolution(markdown: string): string {
	const lines = dropChrome(markCode(markdown));

	/** How far every heading moves up: the shallowest's level, less TOP_HEADING. */
	const depths = pipe(
		lines,
		map(parseHeading),
		filter(isNonNull),
		map((heading) => heading.depth),
	);
	const shift = Math.min(...depths) - TOP_HEADING;

	/** Each line as it is, each heading moved up. */
	const moved = map(lines, (line) => {
		const heading = parseHeading(line);
		if (heading === null) return line.text;
		return `${"#".repeat(Math.min(heading.depth - shift, DEEPEST_HEADING))} ${heading.title}`;
	});
	return moved.join("\n").trim();
}
