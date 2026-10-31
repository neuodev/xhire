/**
 * A question's texts as Markdown, as package writes them: its statement from LeetCode's HTML, and
 * each solution from LeetCode's Markdown, tidied of its page parts.
 */

import type { Element, ElementContent, RootContent, Text } from "hast";
import { fromHtml } from "hast-util-from-html";
import { toMdast } from "hast-util-to-mdast";
import { gfmToMarkdown } from "mdast-util-gfm";
import { toMarkdown } from "mdast-util-to-markdown";

/** Markdown's name for a code block's language, where LeetCode's differs. */
const FENCES: Record<string, string> = {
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
export function fenceOf(language: string): string {
	const name = language.toLowerCase();
	return FENCES[name] ?? name;
}

/** Each character and its raised or lowered form, for the ones Unicode has. */
function table(plain: string, shifted: string): Map<string, string> {
	return new Map(Array.from(shifted, (form, index) => [plain.charAt(index), form]));
}

/** Each character Unicode raises, and its raised form. */
const SUPERSCRIPTS = table(
	"0123456789+-=()abcdefghijklmnoprstuvwxyz",
	"⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖʳˢᵗᵘᵛʷˣʸᶻ",
);
/** Each character Unicode lowers, and its lowered form. */
const SUBSCRIPTS = table("0123456789+-=()aehijklmnoprstuvx", "₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓ");

/** An ordinal's ending, which stays plain: 5<sup>th</sup> → 5th. */
const ORDINALS = new Set(["st", "nd", "rd", "th"]);

/** The zero-width spaces LeetCode's editor leaves. */
const INVISIBLE = /\u200b/g;
/** Non-breaking spaces, written as plain ones. */
const NO_BREAK = /\u00a0/g;

/** Bold and italic, which Markdown cannot start or end with a space. */
const MARKS = new Set(["strong", "b", "em", "i"]);

/** A space between words, as a node. */
const SPACE: Text = { type: "text", value: " " };

/** A node's text, its children's joined: <sup><span>4</span></sup> → "4". */
function textOf(node: ElementContent): string {
	if (node.type === "text") return node.value;
	if (node.type === "element") return node.children.map(textOf).join("");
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
function shifted(element: Element): string {
	const text = textOf(element).replace(INVISIBLE, "").trim();
	const superscript = element.tagName === "sup";
	if (superscript && ORDINALS.has(text)) return text;
	const forms = superscript ? SUPERSCRIPTS : SUBSCRIPTS;
	const characters = Array.from(text);
	if (characters.every((character) => forms.has(character)))
		return characters.map((character) => forms.get(character)).join("");
	const mark = superscript ? "^" : "_";
	return characters.length === 1 ? `${mark}${text}` : `${mark}(${text})`;
}

/** A number's power typed with a caret: the digits after a digit's ^. */
const CARET_POWER = /(?<=\d)\^(\d+)/g;

/**
 * A text's caret powers raised, as a <sup> is (see shifted). Only a number's, so an XOR between
 * names (a ^ b) stays; statements never write one between digits.
 *   10^4 → 10⁴;  2^31 - 1 → 2³¹ - 1;  2^n → 2^n
 */
function raised(text: string): string {
	return text.replace(CARET_POWER, (_, power: string) =>
		Array.from(power, (digit) => SUPERSCRIPTS.get(digit)).join(""),
	);
}

/**
 * A bold or italic element with the spaces at its ends moved out, around it.
 *   <b>Follow-up: </b>Can → <b>Follow-up:</b> Can → **Follow-up:** Can
 */
function spacedOut(element: Element): ElementContent[] {
	const first = element.children.at(0);
	const last = element.children.at(-1);
	const before = first?.type === "text" && first.value.trimStart() !== first.value;
	const after = last?.type === "text" && last.value.trimEnd() !== last.value;
	const end = element.children.length - 1;
	const children = element.children.map((child, index) => {
		if (child.type !== "text") return child;
		const value = index === 0 ? child.value.trimStart() : child.value;
		return { ...child, value: index === end ? value.trimEnd() : value };
	});
	return [...(before ? [SPACE] : []), { ...element, children }, ...(after ? [SPACE] : [])];
}

/** Whether the element holds an example's value, which LeetCode shows as code. */
function isExampleValue({ properties }: Element): boolean {
	return Array.isArray(properties.className) && properties.className.includes("example-io");
}

/**
 * LeetCode's HTML, tidied to become Markdown: raised and lowered text written out (see shifted),
 * caret powers raised (see raised), invisible spaces removed, spaces moved out of bold and italic,
 * and an example's values set as code.
 */
function tidy(nodes: readonly RootContent[]): ElementContent[] {
	return nodes.flatMap((node): ElementContent[] => {
		if (node.type === "text")
			return [{ ...node, value: raised(node.value.replace(INVISIBLE, "").replace(NO_BREAK, " ")) }];
		if (node.type !== "element") return [];
		if (node.tagName === "sup" || node.tagName === "sub")
			return [{ type: "text", value: shifted(node) }];
		const tagName = isExampleValue(node) ? "code" : node.tagName;
		const element = { ...node, tagName, children: tidy(node.children) };
		if (!MARKS.has(tagName)) return [element];
		// LeetCode leaves blank bold around spaces (<b> </b>), which Markdown would write as ****.
		if (isBlank(element)) return [SPACE];
		return spacedOut(element);
	});
}

/** A statement's HTML as Markdown, lists with dashes, tables included. */
export function statementOf(html: string): string {
	const tree = fromHtml(html, { fragment: true });
	const markdown = toMdast({ ...tree, children: tidy(tree.children) });
	return toMarkdown(markdown, { bullet: "-", extensions: [gfmToMarkdown()] }).trim();
}

/** A solution's line, and whether it is code: inside a fence, its fences included. */
type Line = { text: string; code: boolean };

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
 * The solution's lines, each marked as code or not, with each fence's language named as we name
 * it (see fenceOf). A fence closes on a run of the same character, at least as long, with nothing
 * after it.
 *   "```Python3", "x = 1", "```" → "```python" (code), "x = 1" (code), "```" (code)
 */
function scan(markdown: string): Line[] {
	/** The open fence's run, while inside one. */
	let fence: string | null = null;
	return markdown.split("\n").map((text) => {
		const trimmed = text.trimStart();
		const run = trimmed.match(FENCE)?.at(0);
		if (run === undefined) return { text, code: fence !== null };
		const after = trimmed.slice(run.length).trim();
		if (fence === null) {
			fence = run;
			const indent = text.slice(0, text.length - trimmed.length);
			return { text: `${indent}${run}${fenceOf(after)}`, code: true };
		}
		if (run.startsWith(fence) && after === "") fence = null;
		return { text, code: true };
	});
}

/** A heading's level and text, outside code; null for a line that is not one. */
function headingOf({ text, code }: Line): { depth: number; title: string } | null {
	const hashes = code ? undefined : text.match(HASHES)?.at(0);
	if (hashes === undefined) return null;
	return { depth: hashes.length, title: text.slice(hashes.length).trim() };
}

/** LeetCode's headings over its video, whose section goes, and over its write-up. */
const VIDEO = "video solution";
const ARTICLE = "solution article";

/**
 * Whether the line is one of LeetCode's page parts: its contents, its write-up's title, raw HTML
 * other than a playground, or a rule. Every rule goes: headings already part the sections, and a
 * `---` written under a sentence as a rule would make it a heading.
 */
function isChrome(line: Line): boolean {
	if (line.code) return false;
	const heading = headingOf(line);
	if (heading !== null) return heading.title.toLowerCase() === ARTICLE;
	const text = line.text.trim();
	if (text.includes(PLAYER)) return false;
	return RULE.test(text) || text === "[TOC]" || TAGS.test(text);
}

/** The lines without LeetCode's page parts (see isChrome), nor its video's section. */
function withoutChrome(lines: readonly Line[]): Line[] {
	const kept: Line[] = [];
	/** The video heading's level while its section is being skipped. */
	let skipping: number | null = null;
	for (const line of lines) {
		const heading = headingOf(line);
		if (heading !== null && (skipping === null || heading.depth <= skipping))
			skipping = heading.title.toLowerCase() === VIDEO ? heading.depth : null;
		if (skipping === null && !isChrome(line)) kept.push(line);
	}
	return kept;
}

/** The levels a solution's headings take: from 2, under the question's own title, to 3. */
const TOP_HEADING = 2;
const DEEPEST_HEADING = 3;

/**
 * A solution's Markdown, tidied: LeetCode's page parts dropped (see withoutChrome), code blocks'
 * languages named as we name them, and headings moved up so the first sits under the question's
 * title, none deeper than DEEPEST_HEADING. Its math (`$$O(n^2)$$`) and code stay as written.
 *   ### Approach 1, #### Algorithm, ##### Note → ## Approach 1, ### Algorithm, ### Note
 */
export function solutionOf(markdown: string): string {
	const lines = withoutChrome(scan(markdown));
	const depths = lines.flatMap((line) => headingOf(line)?.depth ?? []);
	const shift = Math.min(...depths) - TOP_HEADING;
	return lines
		.map((line) => {
			const heading = headingOf(line);
			if (heading === null) return line.text;
			return `${"#".repeat(Math.min(heading.depth - shift, DEEPEST_HEADING))} ${heading.title}`;
		})
		.join("\n")
		.trim();
}
