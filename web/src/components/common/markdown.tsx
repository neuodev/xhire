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

/** The value as it reads, set in its look; with `math`, its formulas set too. */
export function Markdown({
	value,
	look = "field",
	math = false,
}: {
	value: string;
	look?: Look;
	math?: boolean;
}) {
	const tree = treeOf(value, math ? mathProcessor : processor);
	return (
		<div className={TEXT[look]}>
			{toJsxRuntime(tree, { Fragment, jsx, jsxs, components: { a: Link, pre: Pre, code: Code } })}
		</div>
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
