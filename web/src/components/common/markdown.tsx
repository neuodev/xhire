import { cx } from "class-variance-authority";
import type { Element, ElementContent, Root } from "hast";
import { toJsxRuntime } from "hast-util-to-jsx-runtime";
import type { ComponentProps } from "react";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { SKIP, visit } from "unist-util-visit";

import { blockIn, languageClass } from "@/blog/code";
import { Formula } from "@/components/common/formula";
import { ViewedCode } from "@/editor/block";
import { languageOf } from "@/editor/code";
import { piecesOf } from "@/editor/shifted";

/**
 * Markdown as a document shows it, read-only: a job's description, an assessment's brief, our
 * agent's reply. It renders on the server as plain HTML in the editor's own style (.editor), so
 * what is read is what was written. Raw HTML in it is dropped, never rendered.
 */

/** How text is set: at a form field's size, or at a document's. */
export type Look = "field" | "document";

/** The text's style by look, the editor's included. */
export const TEXT: Record<Look, string> = {
	field: "editor text-body-md text-ink",
	document: "editor text-body-lg text-ink",
};

/** Markdown with GitHub's autolinks, strikethrough and tables, into HTML. */
const processor = unified().use(remarkParse).use(remarkGfm).use(remarkRehype);

/** The same, reading math as LeetCode writes it: `$$x$$`; a single `$` stays a dollar. */
const mathProcessor = unified()
	.use(remarkParse)
	.use(remarkGfm)
	.use(remarkMath, { singleDollarTextMath: false })
	.use(remarkRehype);

/** The blocks that take their direction from their own text, as the editor's do. */
const BLOCKS = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6", "li", "blockquote"]);

/**
 * What opens and closes a marked run in a value (see `marked`): two characters of Unicode's
 * private use area, which no text we keep holds, and which Markdown reads as letters, so they
 * leave its syntax as it is: "**\uE000five\uE001 years**" is still bold.
 */
export const MARK_OPEN = "\uE000";
export const MARK_CLOSE = "\uE001";

/**
 * The value as it reads, set in its look; with `math`, its formulas set too. With `marked`, a
 * class, the runs between MARK_OPEN and MARK_CLOSE are drawn in it (a diff's changed words), even
 * where a run crosses Markdown's own syntax (half in bold, half out). `className` is added to
 * the text's own.
 */
export function Markdown({
	value,
	look = "field",
	math = false,
	marked,
	className,
}: {
	value: string;
	look?: Look;
	math?: boolean;
	marked?: string;
	className?: string;
}) {
	const tree = treeOf(value, math ? mathProcessor : processor);
	if (marked !== undefined) markRuns(tree, marked);
	return (
		<div className={cx(TEXT[look], className)}>
			{toJsxRuntime(tree, {
				Fragment,
				jsx,
				jsxs,
				components: { a: Link, img: Picture, pre: Pre, code: Code },
			})}
		</div>
	);
}

/**
 * Draws the tree's marked runs in the class: walks its text in reading order, a run open from a
 * MARK_OPEN until its MARK_CLOSE, across elements, and splits each text into its pieces, those
 * inside a run wrapped in a <mark> of the class. The marks themselves are dropped.
 *   "a \uE000b" <strong>"c\uE001 d"</strong> → "a ", <mark>b</mark>, <strong><mark>c</mark> d</strong>
 */
function markRuns(tree: Root, className: string): void {
	let open = false;
	visit(tree, "text", (node, index, parent) => {
		if (parent === undefined || index === undefined) return;
		const pieces = markedPieces(node.value, open);
		open = pieces.open;
		const nodes = pieces.pieces.map(({ text, marked }): ElementContent => {
			if (!marked) return { type: "text", value: text };
			const children: ElementContent[] = [{ type: "text", value: text }];
			return {
				type: "element",
				tagName: "mark",
				properties: { className: className.split(" ") },
				children,
			};
		});
		parent.children.splice(index, 1, ...nodes);
		return [SKIP, index + nodes.length];
	});
}

/**
 * A text cut at its marks into pieces, each inside a marked run or not, from whether a run was
 * open as it began; and whether one is open as it ends. Empty pieces are dropped.
 *   "a \uE000b\uE001 c", closed → [a  (no), b (yes),  c (no)], closed
 *   "b\uE001 c", open           → [b (yes),  c (no)], closed
 */
function markedPieces(
	text: string,
	open: boolean,
): { pieces: { text: string; marked: boolean }[]; open: boolean } {
	return text.split(/([\uE000\uE001])/u).reduce<{
		pieces: { text: string; marked: boolean }[];
		open: boolean;
	}>(
		(cut, piece) => {
			if (piece === MARK_OPEN) cut.open = true;
			else if (piece === MARK_CLOSE) cut.open = false;
			else if (piece !== "") cut.pieces.push({ text: piece, marked: cut.open });
			return cut;
		},
		{ pieces: [], open },
	);
}

/**
 * The value's HTML, each block in its own text's direction, Arabic and English side by side, and
 * its raised and lowered runs set as superscripts and subscripts (editor/shifted.ts). Code blocks
 * and formulas are left as written, for Pre and Code to read whole.
 */
function treeOf(value: string, processor: typeof mathProcessor): Root {
	const tree = processor.runSync(processor.parse(value));
	visit(tree, "element", (node) => {
		if (BLOCKS.has(node.tagName)) node.properties.dir = "auto";
		if (isLiteral(node)) return SKIP;
		node.children = node.children.flatMap(shifted);
	});
	return tree;
}

/** Whether an element's text is read whole: a code block's, or a formula's (language-math). */
function isLiteral({ tagName, properties: { className } }: Element): boolean {
	return tagName === "pre" || (Array.isArray(className) && className.includes(`language-${MATH}`));
}

/**
 * A text node as its pieces, each run its element; anything else as it is.
 *   "10⁵" → "10", <sup>5</sup>
 */
function shifted(node: ElementContent): ElementContent[] {
	if (node.type !== "text") return [node];
	return piecesOf(node.value).map((piece) => {
		if (typeof piece === "string") return { type: "text", value: piece };
		return {
			type: "element",
			tagName: piece.tag,
			properties: {},
			children: [{ type: "text", value: piece.plain }],
		};
	});
}

/** A link, opened in a new tab without telling the site where it came from. */
function Link(props: ComponentProps<"a">) {
	return <a {...props} target="_blank" rel="noopener noreferrer nofollow" />;
}

/** The start of an image's address that can be fetched: a site's, or one of ours. */
const FETCHABLE = /^(?:https?:\/\/|\/)/u;

/**
 * An image, left out when nothing serves its address, as with a README's picture of its own
 * repository:
 *   "/r/questions/a.png", "https://img.shields.io/x.svg" → shown;  "docs/shot.png" → left out
 */
function Picture({ src, alt, ...props }: ComponentProps<"img">) {
	if (typeof src !== "string" || !FETCHABLE.test(src)) return null;
	// biome-ignore lint/performance/noImgElement: an image written in Markdown, of any size or host
	return <img src={src} alt={alt} {...props} />;
}

/**
 * A code block, drawn as every one of ours is (common/code.tsx), or a formula on its own line;
 * anything else a `pre` holds as it came.
 */
function Pre({ children, ...props }: ComponentProps<"pre">) {
	const block = blockIn(children);
	if (block === null) return <pre {...props}>{children}</pre>;
	const language = languageClass(block.className);
	if (language === MATH) return <Formula latex={block.code} display />;
	return <ViewedCode code={block.code} language={languageOf(language)} />;
}

/** The language remark-math gives a formula's code: `language-math`. */
const MATH = "math";

/** Code in a sentence, or a formula in one. */
function Code({ className, children, ...props }: ComponentProps<"code">) {
	if (languageClass(className) !== MATH || typeof children !== "string")
		return (
			<code className={className} {...props}>
				{children}
			</code>
		);
	return <Formula latex={children} display={false} />;
}
