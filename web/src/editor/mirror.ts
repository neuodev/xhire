import { closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
import {
	defaultKeymap,
	history,
	historyKeymap,
	indentWithTab,
	insertNewlineKeepIndent,
} from "@codemirror/commands";
import { HighlightStyle, indentUnit, syntaxHighlighting } from "@codemirror/language";
import { search, searchKeymap } from "@codemirror/search";
import { EditorState, type Extension } from "@codemirror/state";
import { drawSelection, EditorView, keymap, lineNumbers } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import type { CodeLanguage } from "@xhire/common";

import { INDENT_GUIDES } from "@/editor/guides";
import { fileMode, languageMode, type ModeName, readMode } from "@/editor/modes";

/**
 * How the technical interview's code is shown in CodeMirror. The candidate's own is edited: brackets
 * close themselves, Enter keeps the line's indent, Tab goes a level deeper, and guides mark each
 * level. Their repository is only read, and searched. Each is coloured by its mode once fetched
 * (modes.ts); one not fetched shows as plain text.
 */

/** The spaces Tab indents by: small, as pressing it twice is easier than erasing. */
const INDENT_SIZE = 2;

/**
 * Code's tokens in the colours of every code block of ours (--code-*, globals.css). Markdown's
 * follow the same roles: a heading reads as a keyword, a link as a link, code as a constant, a
 * quote as a comment, and its marks (`#`, `*`, `>`, backticks) as punctuation.
 */
const TOKENS = HighlightStyle.define([
	{ tag: tags.heading, color: "var(--code-token-keyword)", fontWeight: "600" },
	{ tag: tags.strong, fontWeight: "600" },
	{ tag: tags.emphasis, fontStyle: "italic" },
	{ tag: tags.strikethrough, textDecoration: "line-through" },
	{ tag: [tags.link, tags.url], color: "var(--code-token-link)" },
	{ tag: tags.monospace, color: "var(--code-token-constant)" },
	{ tag: tags.quote, color: "var(--code-token-comment)" },
	{
		tag: [tags.processingInstruction, tags.contentSeparator],
		color: "var(--code-token-punctuation)",
	},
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
	".cm-panels": { backgroundColor: "var(--code-background)", color: "var(--ink)" },
	".cm-panels.cm-panels-top": { borderBottom: "0.5px solid var(--hairline)" },
	".cm-searchMatch": { backgroundColor: "var(--link-soft)", borderRadius: "2px" },
	".cm-searchMatch.cm-searchMatch-selected": {
		backgroundColor: "transparent",
		outline: "1px solid var(--link)",
	},
	".cm-interviewer-selected": {
		backgroundColor: "var(--interviewer-soft)",
		paddingBlock: "1px",
		paddingInlineEnd: "3px",
	},
	".cm-interviewer-first": { borderStartStartRadius: "6px", borderStartEndRadius: "6px" },
	".cm-interviewer-last": { borderEndStartRadius: "6px", borderEndEndRadius: "6px" },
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

/**
 * What code's editable surface tells the browser and its extensions, `label` naming it for screen readers:
 * code is no prose, so neither the browser's spelling, capitals and corrections nor Grammarly, which reads
 * any editable field as text, mark it up or offer fixes (`data-gramm`, `data-gramm_editor` and
 * `data-enable-grammarly` are how a page turns Grammarly off for one field).
 */
export function buildCodeAttributes(label: string): Record<string, string> {
	return {
		"aria-label": label,
		spellcheck: "false",
		autocapitalize: "off",
		autocorrect: "off",
		"data-gramm": "false",
		"data-gramm_editor": "false",
		"data-enable-grammarly": "false",
	};
}

/** Everything the editor of code in `language` needs; `label` names it for screen readers. */
export function buildCodeExtensions(language: CodeLanguage, label: string): Extension {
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
		buildColours(languageMode(language)),
		syntaxHighlighting(TOKENS),
		EditorView.contentAttributes.of(buildCodeAttributes(label)),
		LOOK,
	];
}

/** How code in this mode is coloured: nothing for no mode, or one not fetched yet. */
function buildColours(name: ModeName | null): Extension {
	if (name === null) return [];
	const mode = readMode(name);
	if (mode === null) return [];
	return mode;
}

/**
 * Everything showing a repository's file at `path` needs: read-only, with find in file (Mod-F).
 * `label` names it for screen readers.
 */
export function buildViewerExtensions(path: string, label: string): Extension {
	return [
		lineNumbers(),
		drawSelection(),
		EditorState.readOnly.of(true),
		EditorState.tabSize.of(INDENT_SIZE),
		INDENT_GUIDES,
		search({ top: true }),
		keymap.of([...searchKeymap, ...defaultKeymap]),
		buildColours(fileMode(path)),
		syntaxHighlighting(TOKENS),
		EditorView.contentAttributes.of(buildCodeAttributes(label)),
		LOOK,
	];
}
