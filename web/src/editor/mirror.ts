import { closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
import {
	defaultKeymap,
	history,
	historyKeymap,
	indentWithTab,
	insertNewlineKeepIndent,
} from "@codemirror/commands";
import {
	HighlightStyle,
	indentUnit,
	StreamLanguage,
	type StreamParser,
	syntaxHighlighting,
} from "@codemirror/language";
import { c, cpp, csharp, java, kotlin } from "@codemirror/legacy-modes/mode/clike";
import { go } from "@codemirror/legacy-modes/mode/go";
import { javascript, typescript } from "@codemirror/legacy-modes/mode/javascript";
import { python } from "@codemirror/legacy-modes/mode/python";
import { ruby } from "@codemirror/legacy-modes/mode/ruby";
import { rust } from "@codemirror/legacy-modes/mode/rust";
import { standardSQL } from "@codemirror/legacy-modes/mode/sql";
import { swift } from "@codemirror/legacy-modes/mode/swift";
import { EditorState, type Extension } from "@codemirror/state";
import { drawSelection, EditorView, keymap, lineNumbers } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import type { CodeLanguage } from "@xhire/common";

import { INDENT_GUIDES } from "@/editor/guides";

/**
 * How the technical interview's code is edited in CodeMirror: brackets close themselves, Enter
 * keeps the line's indent, Tab goes a level deeper, and guides mark each level.
 */

/** How each language is coloured. PHP has no mode of its own, and C's is close to it. */
const MODES: Record<CodeLanguage, StreamParser<unknown>> = {
	c,
	cpp,
	csharp,
	go,
	java,
	javascript,
	kotlin,
	php: c,
	python,
	ruby,
	rust,
	sql: standardSQL,
	swift,
	typescript,
};

/** The spaces Tab indents by: small, as pressing it twice is easier than erasing. */
const INDENT_SIZE = 2;

/** Code's tokens in the colours of every code block of ours (--code-*, globals.css). */
const TOKENS = HighlightStyle.define([
	{ tag: tags.keyword, color: "var(--code-token-keyword)" },
	{
		tag: [
			tags.definition(tags.variableName),
			tags.function(tags.variableName),
			tags.function(tags.propertyName),
			tags.standard(tags.variableName),
			tags.typeName,
			tags.className,
		],
		color: "var(--code-token-function)",
	},
	{ tag: [tags.string, tags.regexp], color: "var(--code-token-string)" },
	{ tag: [tags.number, tags.bool, tags.null, tags.atom], color: "var(--code-token-constant)" },
	{ tag: [tags.punctuation, tags.operator], color: "var(--code-token-punctuation)" },
	{ tag: tags.comment, color: "var(--code-token-comment)" },
]);

/**
 * DESIGN.md's code block, filling its parent so a click below the last line lands in it, and the
 * interviewer's cursor in it (presence.ts).
 */
const LOOK = EditorView.theme({
	"&": { height: "100%", backgroundColor: "transparent", color: "var(--ink)", fontSize: "14px" },
	"&.cm-focused": { outline: "none" },
	".cm-scroller": { fontFamily: "var(--font-mono)", lineHeight: "20px" },
	".cm-content": { padding: "10px 12px 10px 0" },
	".cm-cursor": { borderLeftColor: "var(--body)", borderLeftWidth: "2px" },
	".cm-selectionBackground": { borderRadius: "3px" },
	"&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground": {
		backgroundColor: "var(--link-soft)",
	},
	".cm-gutters": {
		backgroundColor: "var(--code-background)",
		border: "none",
		color: "var(--faint)",
	},
	".cm-lineNumbers .cm-gutterElement": { padding: "0 12px" },
	".cm-interviewer-selected": {
		backgroundColor: "var(--interviewer-soft)",
		paddingBlock: "1px",
		paddingInlineEnd: "3px",
	},
	".cm-interviewer-first": { borderStartStartRadius: "6px", borderStartEndRadius: "6px" },
	".cm-interviewer-last": { borderEndStartRadius: "6px", borderEndEndRadius: "6px" },
	".cm-interviewer-caret": {
		display: "inline-block",
		width: "2px",
		height: "1lh",
		marginInlineStart: "-2px",
		verticalAlign: "top",
		backgroundColor: "var(--interviewer)",
	},
	".cm-interviewer-name": {
		display: "inline-block",
		marginBlockStart: "1px",
		marginInlineStart: "4px",
		paddingInline: "7px",
		verticalAlign: "top",
		color: "var(--on-interviewer)",
		backgroundColor: "var(--interviewer)",
		borderRadius: "9999px",
		fontFamily: "var(--font-sans)",
		fontSize: "13px",
		fontWeight: "500",
		lineHeight: "18px",
		pointerEvents: "none",
	},
});

/** Everything the editor of code in `language` needs; `label` names it for screen readers. */
export function codeExtensions(language: CodeLanguage, label: string): Extension {
	return [
		lineNumbers(),
		history(),
		drawSelection(),
		closeBrackets(),
		indentUnit.of(" ".repeat(INDENT_SIZE)),
		EditorState.tabSize.of(INDENT_SIZE),
		INDENT_GUIDES,
		keymap.of([
			...closeBracketsKeymap,
			{ key: "Enter", run: insertNewlineKeepIndent },
			indentWithTab,
			...defaultKeymap,
			...historyKeymap,
		]),
		StreamLanguage.define(MODES[language]),
		syntaxHighlighting(TOKENS),
		EditorView.contentAttributes.of({ "aria-label": label }),
		LOOK,
	];
}
