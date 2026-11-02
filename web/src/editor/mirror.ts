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
import { css } from "@codemirror/legacy-modes/mode/css";
import { go } from "@codemirror/legacy-modes/mode/go";
import { javascript, json, typescript } from "@codemirror/legacy-modes/mode/javascript";
import { python } from "@codemirror/legacy-modes/mode/python";
import { ruby } from "@codemirror/legacy-modes/mode/ruby";
import { rust } from "@codemirror/legacy-modes/mode/rust";
import { shell } from "@codemirror/legacy-modes/mode/shell";
import { standardSQL } from "@codemirror/legacy-modes/mode/sql";
import { swift } from "@codemirror/legacy-modes/mode/swift";
import { toml } from "@codemirror/legacy-modes/mode/toml";
import { html, xml } from "@codemirror/legacy-modes/mode/xml";
import { yaml } from "@codemirror/legacy-modes/mode/yaml";
import { search, searchKeymap } from "@codemirror/search";
import { EditorState, type Extension } from "@codemirror/state";
import { drawSelection, EditorView, keymap, lineNumbers } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import type { CodeLanguage } from "@xhire/common";

import { INDENT_GUIDES } from "@/editor/guides";
import { readExtension } from "@/repository/preview";

/**
 * How the technical interview's code is shown in CodeMirror. The candidate's own is edited: brackets
 * close themselves, Enter keeps the line's indent, Tab goes a level deeper, and guides mark each
 * level. Their repository is only read, and searched.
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

/** How a repository's files are coloured, by extension. Any other shows as plain text. */
const FILE_MODES: Record<string, StreamParser<unknown>> = {
	bash: shell,
	c,
	cc: cpp,
	cjs: javascript,
	cpp,
	cs: csharp,
	css,
	go,
	h: c,
	hpp: cpp,
	htm: html,
	html,
	java,
	js: javascript,
	json,
	jsx: javascript,
	kt: kotlin,
	mjs: javascript,
	php: c,
	py: python,
	rb: ruby,
	rs: rust,
	sh: shell,
	sql: standardSQL,
	swift,
	toml,
	ts: typescript,
	tsx: typescript,
	xml,
	yaml,
	yml: yaml,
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
		StreamLanguage.define(MODES[language]),
		syntaxHighlighting(TOKENS),
		EditorView.contentAttributes.of({ "aria-label": label }),
		LOOK,
	];
}

/** How the file at `path` is coloured: nothing for one we have no mode for. */
function buildFileColours(path: string): Extension {
	const mode = FILE_MODES[readExtension(path)];
	if (mode === undefined) return [];
	return StreamLanguage.define(mode);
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
		buildFileColours(path),
		syntaxHighlighting(TOKENS),
		EditorView.contentAttributes.of({ "aria-label": label }),
		LOOK,
	];
}
