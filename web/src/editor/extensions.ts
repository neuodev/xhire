import { Extension, type Extensions } from "@tiptap/core";
import CodeBlock from "@tiptap/extension-code-block";
import Image from "@tiptap/extension-image";
import { Markdown } from "@tiptap/markdown";
import { ReactNodeViewRenderer } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { createHighlightPlugin } from "prosemirror-highlight";

import { EditableCode } from "@/editor/block";
import { parser } from "@/editor/code";

/**
 * What every text of ours is written and read with: a job's description, an assessment's brief,
 * the agent's replies, a blog post. Its value is Markdown, as it is stored: headings, paragraphs
 * with bold, italic, struck, code and links, lists, quotes, rules, and code blocks highlighted
 * by their language. The blog's editor adds its own blocks on top (components/posts/content.ts).
 *
 * `headings` are the levels a text may hold: [2, 3] under a page's own title, [2, 3, 4] in a
 * post. A deeper one, typed or pasted, takes the first level. With `images`, it keeps the images
 * in its lines, as a question's statement shows them.
 */
export function textExtensions({
	headings,
	images = false,
}: {
	headings: HeadingLevel[];
	images?: boolean;
}): Extensions {
	return [
		...(images ? [Image.configure({ inline: true })] : []),
		StarterKit.configure({
			heading: { levels: headings },
			// Markdown has no underline, so nothing could keep it.
			underline: false,
			// Ours below, with its language menu and highlighting.
			codeBlock: false,
			link: LINK,
		}),
		CodeBlock.extend({ addNodeView: () => ReactNodeViewRenderer(EditableCode) }).configure({
			enableTabIndentation: true,
			tabSize: TAB_SIZE,
		}),
		Highlight,
		Markdown.configure({ markedOptions: { gfm: true } }),
	];
}

/** A heading level a text may hold; the page's title is its only h1. */
type HeadingLevel = 2 | 3 | 4;

/** The spaces Tab indents a line of code by. */
const TAB_SIZE = 2;

/**
 * Links: a typed or pasted URL becomes one; a click edits rather than follows it while writing,
 * and opens it in a new tab once read. Only web and mail links.
 */
const LINK = {
	openOnClick: false,
	autolink: true,
	defaultProtocol: "https",
	protocols: ["http", "https", "mailto"],
	HTMLAttributes: { rel: "noopener noreferrer nofollow", target: "_blank" },
};

/** Highlights every code block as it is typed (editor/code.ts's parser). */
const Highlight = Extension.create({
	name: "codeHighlight",
	addProseMirrorPlugins: () => [createHighlightPlugin({ parser })],
});
