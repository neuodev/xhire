import { Extension, type Extensions, Node as TiptapNode } from "@tiptap/core";
import CodeBlock from "@tiptap/extension-code-block";
import Image from "@tiptap/extension-image";
import { UndoRedo } from "@tiptap/extensions";
import { Markdown } from "@tiptap/markdown";
import type { Node } from "@tiptap/pm/model";
import { Plugin } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { ReactNodeViewRenderer } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { createHighlightPlugin } from "prosemirror-highlight";

import { EditableCode, FillingCode } from "@/editor/block";
import { parser } from "@/editor/code";
import { runsIn } from "@/editor/shifted";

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
		OurCodeBlock,
		Highlight,
		Shifted,
		Markdown.configure({ markedOptions: { gfm: true } }),
	];
}

/** A heading level a text may hold; the page's title is its only h1. */
type HeadingLevel = 2 | 3 | 4;

/** The spaces Tab indents a line of code by. */
const TAB_SIZE = 2;

/** Our code block (editor/block.tsx): its language menu and copy button, and Tab indenting. */
const OurCodeBlock = CodeBlock.extend({
	addNodeView: () => ReactNodeViewRenderer(EditableCode),
}).configure({ enableTabIndentation: true, tabSize: TAB_SIZE });

/** A document holding one code block and nothing else. */
const CodeDocument = TiptapNode.create({ name: "doc", topNode: true, content: "codeBlock" });

/** Plain text, the code block's content. */
const Text = TiptapNode.create({ name: "text", group: "inline" });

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

/**
 * What the technical interview's code is written in: one code block as the whole document,
 * filling it, with undo. Its pane picks the language (components/call/code.tsx).
 */
export const CODE_EXTENSIONS: Extensions = [
	CodeDocument,
	Text,
	UndoRedo,
	OurCodeBlock.extend({ addNodeView: () => ReactNodeViewRenderer(FillingCode) }).configure({
		exitOnTripleEnter: false,
		exitOnArrowDown: false,
	}),
	Highlight,
];

/**
 * Sets every raised or lowered run (editor/shifted.ts) as a superscript or subscript while the
 * text keeps its characters: the run is hidden, and its element drawn after it. Found again only
 * when the text changes.
 */
const Shifted = Extension.create({
	name: "shifted",
	addProseMirrorPlugins: () => [
		new Plugin<DecorationSet>({
			state: {
				init: (_, { doc }) => shiftedIn(doc),
				apply: (transaction, set) => (transaction.docChanged ? shiftedIn(transaction.doc) : set),
			},
			props: {
				decorations(state) {
					return this.getState(state);
				},
			},
		}),
	],
});

/** Hides a run's characters, keeping them in the text and under the caret. */
const HIDDEN = { class: "text-[0px]" };

/**
 * Every run in the document, as its decorations: in "10⁵" at 4, the ⁵ from 6 to 7 hidden, and
 * <sup>5</sup> drawn at 7, in the run's marks so a code span stays one box.
 */
function shiftedIn(doc: Node): DecorationSet {
	const decorations: Decoration[] = [];
	doc.descendants((node, pos) => {
		if (node.text === undefined) return;
		for (const { tag, plain, from, to } of runsIn(node.text))
			decorations.push(
				Decoration.inline(pos + from, pos + to, HIDDEN),
				Decoration.widget(pos + to, () => shiftedElement(tag, plain), {
					side: -1,
					marks: node.marks,
					key: `${tag}:${plain}`,
				}),
			);
	});
	return DecorationSet.create(doc, decorations);
}

/** A run's element: ("sup", "5") → <sup>5</sup>. */
function shiftedElement(tag: string, plain: string): HTMLElement {
	const element = document.createElement(tag);
	element.textContent = plain;
	return element;
}
