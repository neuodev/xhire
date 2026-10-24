import {
	type Editor,
	type Extensions,
	mergeAttributes,
	Node,
	type NodeViewRenderer,
} from "@tiptap/core";
import Image from "@tiptap/extension-image";
import { TableKit } from "@tiptap/extension-table";
import { Placeholder } from "@tiptap/extensions";
import { Markdown } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";

import { escapeBraces } from "@/blog/braces";
import { CALLOUT_TONES, type CalloutTone } from "@/blog/parse";

/**
 * What a post's editor holds, and how it reads and writes it as the MDX the post is stored and
 * published as (blog/parse.ts reads it back): headings from ## (the title is the post's only #),
 * paragraphs with bold, italic, struck, code and links, lists, quotes, code blocks, rules,
 * GitHub's tables, images (each a block, which the post shows as a figure, its title the
 * caption) and our Callout. Nothing else exists in the editor, so nothing else reaches the post.
 *
 *   ## Why a week                         → a heading
 *   We **hire** in a {week}.              → "We **hire** in a \{week\}." (MDX would run {week})
 *   ![Team](https://…/a.png "Our team")   → an image, captioned
 *   <Callout tone="warning">              → a warning callout, holding its paragraphs
 *
 *   Mind the gap.
 *
 *   </Callout>
 *
 * `calloutView` draws a callout in the editor as the post does (its icon beside its text); left
 * out, as where nothing is drawn (the tests), a callout is a bare aside.
 */
export function contentExtensions({
	placeholder,
	calloutView,
}: {
	placeholder: string;
	calloutView?: NodeViewRenderer;
}): Extensions {
	const callout =
		calloutView === undefined ? Callout : Callout.extend({ addNodeView: () => calloutView });
	return [
		StarterKit.configure({
			heading: { levels: [2, 3, 4] },
			// Markdown has no underline.
			underline: false,
			link: {
				openOnClick: false,
				autolink: true,
				defaultProtocol: "https",
				protocols: ["http", "https", "mailto"],
			},
		}),
		Image.configure({ inline: false }),
		TableKit,
		callout,
		Markdown.configure({ markedOptions: { gfm: true } }),
		Placeholder.configure({ placeholder }),
	];
}

/**
 * The editor's content as the post's MDX: its Markdown (which encodes `<` in text as `&lt;`,
 * so it never opens a component), with the braces in its text escaped (escapeBraces), so none
 * runs as code.
 */
export function mdxOf(editor: Editor): string {
	return escapeBraces(editor.getMarkdown());
}

/**
 * Our Callout (blog/parse.ts): an aside holding blocks, a note or a warning, written as the tag
 * the post's MDX takes, one on its own line, read back from it whether it spans lines or one.
 */
const Callout = Node.create({
	name: "callout",
	group: "block",
	content: "block+",
	defining: true,

	addAttributes() {
		return {
			tone: {
				default: "note" satisfies CalloutTone,
				parseHTML: (element: HTMLElement) => toneOf(element.getAttribute("data-tone")),
				renderHTML: (attributes: { tone: CalloutTone }) => ({ "data-tone": attributes.tone }),
			},
		};
	},

	parseHTML() {
		return [{ tag: "aside[data-tone]" }];
	},

	renderHTML({ HTMLAttributes }) {
		return ["aside", mergeAttributes({ class: "callout" }, HTMLAttributes), 0];
	},

	markdownTokenizer: {
		name: "callout",
		level: "block",
		start: (src: string) => src.indexOf("<Callout"),
		tokenize: (src, _tokens, lexer) => {
			const found = CALLOUT.exec(src);
			if (found === null) return undefined;
			const [raw, tone, inner] = found;
			return {
				type: "callout",
				raw,
				tone: toneOf(tone ?? null),
				tokens: lexer.blockTokens((inner ?? "").trim()),
			};
		},
	},

	parseMarkdown: (token, helpers) => ({
		type: "callout",
		attrs: { tone: toneOf(typeof token.tone === "string" ? token.tone : null) },
		content: helpers.parseChildren(token.tokens ?? []),
	}),

	renderMarkdown: (node, helpers) => {
		const tone = toneOf(typeof node.attrs?.tone === "string" ? node.attrs.tone : null);
		const inner = helpers.renderChildren(node.content ?? [], "\n\n");
		return `<Callout tone="${tone}">\n\n${inner}\n\n</Callout>`;
	},
});

/**
 * A Callout's tag and what it holds, from the start of the text: over lines, or on one.
 *   <Callout tone="warning">\n\nMind it.\n\n</Callout>  ·  <Callout>Mind it.</Callout>
 */
const CALLOUT = /^<Callout(?:\s+tone="([a-z]+)")?\s*>([\s\S]*?)<\/Callout>[^\S\n]*(?:\n+|$)/;

/** A tone as a callout takes it: one of ours, else a note. */
function toneOf(value: string | null): CalloutTone {
	return CALLOUT_TONES.find((tone) => tone === value) ?? "note";
}
