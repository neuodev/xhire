"use client";

import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { HighlightStyle, StreamLanguage, syntaxHighlighting } from "@codemirror/language";
import { properties } from "@codemirror/legacy-modes/mode/properties";
import { type Diagnostic, linter } from "@codemirror/lint";
import { EditorState } from "@codemirror/state";
import { EditorView, placeholder as hint, keymap, lineNumbers } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { useEffect, useRef } from "react";

import { type BulkProblem, readBulk } from "@/components/vault/bulk";

/**
 * An env file, edited in CodeMirror: numbered lines, undo, and its `properties` mode, which reads
 * `KEY=value` lines and `#` comments as an env file has them. A line with a problem (bulk.ts) gets
 * a wavy red underline, its message on hover. The editor keeps its own text and reports each
 * change (onChange); left to right whatever the page's direction, as code is.
 */
export function EnvEditor({
	label,
	placeholder,
	describe,
	onChange,
}: {
	/** What the editor is, for screen readers. */
	label: string;
	/** A sample of the lines that go in it, shown faintly while it is empty. */
	placeholder: string;
	/** A problem's message in the page's language. */
	describe(problem: BulkProblem): string;
	/** Hears the whole text after each change. */
	onChange(text: string): void;
}) {
	/** Where the editor mounts. */
	const host = useRef<HTMLDivElement>(null);

	/** The latest callbacks, for the editor made once on mount. */
	const latest = useRef({ describe, onChange });
	useEffect(() => {
		latest.current = { describe, onChange };
	});

	/**
	 * The editor, made once: numbered lines, undo, the env file's mode in our code colours,
	 * wrapped lines, the placeholder, and its problems drawn as the text changes.
	 */
	useEffect(() => {
		if (host.current === null) return;
		const view = new EditorView({
			parent: host.current,
			state: EditorState.create({
				extensions: [
					lineNumbers(),
					history(),
					keymap.of([...defaultKeymap, ...historyKeymap]),
					StreamLanguage.define(properties),
					syntaxHighlighting(TONES),
					EditorView.lineWrapping,
					hint(placeholder),
					EditorView.contentAttributes.of({
						"aria-label": label,
						spellcheck: "false",
						autocapitalize: "off",
						autocorrect: "off",
					}),
					linter((editor) => diagnosticsOf(editor, latest.current.describe), {
						delay: LINT_DELAY_MS,
					}),
					EditorView.updateListener.of((update) => {
						if (update.docChanged) latest.current.onChange(update.state.doc.toString());
					}),
					LOOK,
				],
			}),
		});
		return () => view.destroy();
	}, [label, placeholder]);

	return (
		<div
			ref={host}
			dir="ltr"
			className="overflow-hidden rounded-sm border border-hairline bg-canvas focus-within:outline-2 focus-within:outline-link"
		/>
	);
}

/** How long after typing stops the problems are drawn again, in milliseconds. */
const LINT_DELAY_MS = 150;

/** The text's problems, each underlining its whole line. */
function diagnosticsOf(view: EditorView, describe: (problem: BulkProblem) => string): Diagnostic[] {
	const { doc } = view.state;
	return readBulk(doc.toString()).problems.map(({ line, problem }) => {
		const { from, to } = doc.line(line);
		return { from, to, severity: "error", message: describe(problem) };
	});
}

/**
 * The env file in the colours of every code block of ours (--code-*, globals.css): names in
 * ink, values as strings, comments grey.
 */
const TONES = HighlightStyle.define([
	{ tag: tags.definition(tags.variableName), color: "var(--code-foreground)" },
	{ tag: tags.quote, color: "var(--code-token-string)" },
	{ tag: tags.comment, color: "var(--code-token-comment)" },
]);

/**
 * The editor in DESIGN.md's code-block look, in light and dark alike through the theme's CSS
 * variables: Geist Mono at the body size (14px on 20px lines), the canvas behind it, and the line
 * numbers stepped back in faint grey with no rule beside them, which next to the caret read as a
 * second one. The text and the numbers' column both fill the editor's height, empty or not.
 */
const LOOK = EditorView.theme({
	"&": { backgroundColor: "transparent", color: "var(--ink)", fontSize: "14px" },
	"&.cm-focused": { outline: "none" },
	".cm-scroller": { fontFamily: "var(--font-mono)", lineHeight: "20px" },
	".cm-content, .cm-gutter": { minHeight: "12rem" },
	".cm-content": { caretColor: "var(--ink)", padding: "10px 12px 10px 0" },
	".cm-gutters": { backgroundColor: "transparent", border: "none", color: "var(--faint)" },
	".cm-lineNumbers .cm-gutterElement": { padding: "0 12px" },
	".cm-activeLineGutter": { backgroundColor: "transparent", color: "var(--mute)" },
	".cm-placeholder": { color: "var(--faint)" },
	"&.cm-focused .cm-selectionBackground, .cm-selectionBackground": {
		backgroundColor: "var(--link-soft)",
	},
});
