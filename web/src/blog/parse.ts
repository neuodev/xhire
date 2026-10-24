/**
 * A post's MDX, read into the tree its page renders (Body), with what the page shows beside it:
 * its table of contents and its reading time. It runs anywhere (the post's page on the server,
 * the editor's preview in the browser), as nothing in a post is ever run: Workers cannot evaluate
 * code, and a post holds none. What MDX allows beyond Markdown is limited to our own components
 * with plain text attributes; anything else is a Problem, at its line and column, and a post with
 * one cannot be published.
 *
 *   parse("## Why\n\nWe <Callout tone=\"note\">hire</Callout>.")
 *   → { post: { tree, headings: [{ depth: 2, text: "Why", id: "why" }], minutes: 1 }, problems: [] }
 *   parse("Hi {name}")
 *   → { post: { tree: "Hi " … }, problems: [{ kind: "expression", line: 1, column: 4, detail: "name" }] }
 *   parse("<Callout")
 *   → { post: null, problems: [{ kind: "syntax", line: 1, column: 9, detail: "Unexpected end of file…" }] }
 */
import { safe } from "@xhire/common";
import GithubSlugger from "github-slugger";
import type { Element, ElementContent, Root as HastRoot } from "hast";
import { toString as textOf } from "hast-util-to-string";
import type { Data, Root as MdastRoot, Nodes } from "mdast";
import type {
	MdxJsxAttribute,
	MdxJsxExpressionAttribute,
	MdxJsxFlowElement,
	MdxJsxTextElement,
} from "mdast-util-mdx-jsx";
import remarkGfm from "remark-gfm";
import remarkMdx from "remark-mdx";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { CONTINUE, SKIP, visit } from "unist-util-visit";
import { VFileMessage } from "vfile-message";
import { z } from "zod";

/**
 * What is wrong in a post's MDX:
 *   syntax      it is not MDX: the parser's message (an unclosed tag, a stray `<` or `{`)
 *   expression  a `{…}`, in the text or as an attribute's value: code, which a post never runs
 *   import      an `import` or `export` line
 *   element     a tag that is not one of our components (`<div>`, `<Chart>`), by its name
 *   attribute   a component's attributes are not the ones it takes, by the component's name
 *   placement   a component within a sentence: each is a block, alone in its paragraph
 *   heading     a top-level `#` heading: the post's title is its only one, so sections start at `##`
 */
export const PROBLEM_KINDS = [
	"syntax",
	"expression",
	"import",
	"element",
	"attribute",
	"placement",
	"heading",
] as const;

export type ProblemKind = (typeof PROBLEM_KINDS)[number];

/** A problem, where it starts in the source (both from 1), and what it is about. */
export type Problem = { kind: ProblemKind; line: number; column: number; detail: string };

/** A section in the table of contents: a `##` or a `###` heading, and its anchor. */
export type Heading = { depth: 2 | 3; text: string; id: string };

/** A post, read: the tree Body renders, its sections, and its reading time in minutes. */
export type Parsed = { tree: HastRoot; headings: Heading[]; minutes: number };

/** What parse() gives: the post (null when it is not MDX at all), and every problem in it. */
export type Parse = { post: Parsed | null; problems: Problem[] };

/**
 * How many words a reader reads a minute: about 200 in English, and in Arabic, whose words run
 * longer but fewer.
 */
export const WORDS_PER_MINUTE = 200;

/** A callout's tones: a note aside, or a warning to heed. */
export const CALLOUT_TONES = ["note", "warning"] as const;

export type CalloutTone = (typeof CALLOUT_TONES)[number];

/**
 * Our components, by the name a post writes them with, and the attributes each takes. Each
 * becomes a plain HTML element, which Body styles:
 *   <Callout tone="warning">…</Callout>  → <aside data-tone="warning">…</aside>
 */
const COMPONENTS = {
	Callout: {
		attributes: z.strictObject({ tone: z.enum(CALLOUT_TONES).default("note") }),
		element: ({ tone }: { tone: CalloutTone }) => ({
			hName: "aside",
			hProperties: { dataTone: tone },
		}),
	},
};

/** A component's name, as a post writes it. */
type ComponentName = keyof typeof COMPONENTS;

function isComponent(name: string | null): name is ComponentName {
	return name !== null && Object.hasOwn(COMPONENTS, name);
}

/** Markdown with GitHub's tables, task lists and autolinks, MDX's components, and HTML out. */
const processor = unified().use(remarkParse).use(remarkGfm).use(remarkMdx).use(remarkRehype);

/** Reads the post's MDX. */
export function parse(source: string): Parse {
	const parsed = safe(() => processor.parse(source));
	if (parsed.errored()) return { post: null, problems: [syntaxProblem(parsed.error())] };

	const markdown = parsed.unwrap();
	const problems = checkMarkdown(markdown);
	const tree = processor.runSync(markdown);
	// Where each element came from in the source: the page has no use for it, and the cache
	// would keep it for every node.
	visit(tree, (node) => {
		delete node.position;
	});
	const headings = shapeHtml(tree);
	const words = textOf(tree).split(/\s+/).filter(Boolean).length;
	return {
		post: { tree, headings, minutes: Math.max(1, Math.round(words / WORDS_PER_MINUTE)) },
		problems: problems.sort((a, b) => a.line - b.line || a.column - b.column),
	};
}

/**
 * Where a node or an error starts in the source, both from 1. The parser places every node and
 * every error it gives, so one without a place is a bug, and throws.
 */
const PlaceSchema = z.strictObject({
	line: z.number().int().positive(),
	column: z.number().int().positive(),
	offset: z.number().int().optional(),
});

/** The parser's error as a problem; anything else it threw is a bug, and throws. */
function syntaxProblem(error: Error): Problem {
	const message = z.instanceof(VFileMessage).parse(error);
	const { line, column } = PlaceSchema.parse({ line: message.line, column: message.column });
	return { kind: "syntax", line, column, detail: message.reason };
}

/**
 * Finds the Markdown tree's problems, and has HTML leave them out, so a preview still shows the
 * rest: an expression or an import shows nothing, and a tag that is not a component (or has the
 * wrong attributes, or sits within a sentence) shows its content alone. A component becomes its
 * HTML element.
 */
function checkMarkdown(tree: MdastRoot): Problem[] {
	const problems: Problem[] = [];
	const report = (kind: ProblemKind, node: Nodes, detail: string) => {
		const { line, column } = PlaceSchema.parse(node.position?.start);
		problems.push({ kind, line, column, detail });
	};

	visit(tree, (node, _index, parent) => {
		if (node.type === "heading" && node.depth === 1) report("heading", node, "#");
		if (node.type === "mdxFlowExpression" || node.type === "mdxjsEsm") {
			report(node.type === "mdxjsEsm" ? "import" : "expression", node, node.value);
			node.data = { hName: "div", hChildren: [] };
		}
		if (node.type === "mdxTextExpression") {
			report("expression", node, node.value);
			node.data = { hName: "span", hChildren: [] };
		}
		if (node.type !== "mdxJsxFlowElement" && node.type !== "mdxJsxTextElement") return;

		const alone = parent?.type === "paragraph" && contentOf(parent.children).length === 1;
		const { problem, data } = componentOf({ node, alone });
		if (problem !== null) report(problem, node, node.name ?? "<>");
		node.data = data;
	});
	return problems;
}

/** A paragraph's content, without the spaces between its parts. */
function contentOf<T extends { type: string }>(children: T[]): T[] {
	return children.filter(
		(child) => !("value" in child && child.type === "text" && isBlank(child.value)),
	);
}

/** Whether a text is only spaces. */
function isBlank(value: unknown): boolean {
	return typeof value === "string" && value.trim() === "";
}

/**
 * What a tag becomes in HTML, and what is wrong with it: its component's element, or, for a tag
 * that is not a component, has an expression among its attributes, the wrong ones, or sits
 * within a sentence (not `alone` in its paragraph), a plain wrapper for its content (a block's,
 * or a phrase's within a line). A component alone in its paragraph is the block shapeHtml lifts
 * out of it.
 *   <Callout tone="warning">  → { problem: null, data: { hName: "aside", … } }
 *   <Callout tone="loud">     → { problem: "attribute", data: { hName: "div" } }
 *   We <Callout>hire</Callout> → { problem: "placement", data: { hName: "span" } }
 *   <span>                    → { problem: "element", data: { hName: "span" } }
 */
function componentOf({
	node,
	alone,
}: {
	node: MdxJsxFlowElement | MdxJsxTextElement;
	alone: boolean;
}): { problem: ProblemKind | null; data: Data } {
	const inline = node.type === "mdxJsxTextElement";
	const wrapper = { hName: inline ? "span" : "div" };
	if (!isComponent(node.name)) return { problem: "element", data: wrapper };
	const values = attributesOf(node.attributes);
	if (values === null) return { problem: "expression", data: wrapper };
	const component = COMPONENTS[node.name];
	const props = component.attributes.safeParse(values);
	if (!props.success) return { problem: "attribute", data: wrapper };
	if (inline && !alone) return { problem: "placement", data: wrapper };
	return { problem: null, data: component.element(props.data) };
}

/**
 * A tag's attributes, by name, each a text value (`true` when it has none: `<Callout open>`);
 * null when one is an expression (`tone={x}`, `{...props}`).
 */
function attributesOf(
	attributes: Array<MdxJsxAttribute | MdxJsxExpressionAttribute>,
): Record<string, string | true> | null {
	const values: Record<string, string | true> = {};
	for (const attribute of attributes) {
		if (attribute.type === "mdxJsxExpressionAttribute") return null;
		const { name, value } = attribute;
		if (value !== null && typeof value !== "string") return null;
		values[name] = value ?? true;
	}
	return values;
}

/** The headings that make a section, and their depth in the table of contents. */
const SECTIONS = new Map<string, Heading["depth"]>([
	["h2", 2],
	["h3", 3],
]);

/**
 * Shapes the HTML tree for the page, and gives its sections:
 *   - each heading gets an id from its text, as GitHub makes them ("Why we hire" → "why-we-hire",
 *     the second "Why" → "why-1"), for the table of contents to link to;
 *   - an image alone in its paragraph becomes a figure, its title the caption:
 *     ![A team](a.png "Our team") → <figure><img alt="A team"><figcaption>Our team</figcaption></figure>
 *   - a component written on one line, alone in its paragraph, becomes the block it is:
 *     <Callout>Note.</Callout> → <aside data-tone="note">Note.</aside>, not <p><aside>…</aside></p>
 */
function shapeHtml(tree: HastRoot): Heading[] {
	const slugger = new GithubSlugger();
	const headings: Heading[] = [];
	visit(tree, "element", (node) => {
		// A heading with an id already is GFM's footnotes' label, which their links point to.
		if (/^h[1-6]$/.test(node.tagName) && node.properties.id === undefined) {
			const text = textOf(node).trim();
			const id = slugger.slug(text);
			node.properties.id = id;
			const depth = SECTIONS.get(node.tagName);
			if (depth !== undefined) headings.push({ depth, text, id });
			return SKIP;
		}
		const only = loneElement(node);
		if (only?.tagName === "img") {
			node.tagName = "figure";
			node.children = figureOf(only);
		}
		if (only?.tagName === "aside") {
			node.tagName = only.tagName;
			node.properties = only.properties;
			node.children = only.children;
		}
		return CONTINUE;
	});
	return headings;
}

/** The element a paragraph holds alone, but for spaces around it; null for any other. */
function loneElement(node: Element): Element | null {
	if (node.tagName !== "p") return null;
	const [only, ...rest] = contentOf(node.children);
	if (only === undefined || rest.length > 0 || only.type !== "element") return null;
	return only;
}

/** A figure's content: the image, captioned by its title when it has one. */
function figureOf(image: Element): ElementContent[] {
	const { title, ...properties } = image.properties;
	const img: Element = { ...image, properties };
	if (typeof title !== "string" || title.trim() === "") return [img];
	const caption: Element = {
		type: "element",
		tagName: "figcaption",
		properties: {},
		children: [{ type: "text", value: title }],
	};
	return [img, caption];
}
