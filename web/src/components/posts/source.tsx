"use client";

import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { EditorState } from "@codemirror/state";
import { EditorView, placeholder as hint, keymap } from "@codemirror/view";
import { useEffect, useRef } from "react";

import { useLatest } from "@/hooks/latest";

/**
 * A post's MDX, edited in CodeMirror as the page's own text, as Linear edits an issue's
 * description: no box and no line numbers, in the post's reading type, lines wrapping. Each
 * line runs in its own text's direction, so an Arabic paragraph reads right to left beside an
 * English one, whatever the page's direction. The editor keeps its own text, starting from
 * `initial`, and reports each change (onChange); another language's text is another editor
 * (its key).
 */
export function Source({
	label,
	placeholder,
	initial,
	onChange,
}: {
	/** What the editor is, for screen readers. */
	label: string;
	/**
	 * One line: CodeMirror draws the caret as tall as the empty line holding the placeholder, so a
	 * placeholder of several lines stretches the caret over all of them.
	 */
	placeholder: string;
	initial: string;
	onChange(text: string): void;
}) {
	const host = useRef<HTMLDivElement>(null);
	// The text and the callback the editor is made with, once, on mount.
	const latest = useLatest({ initial, onChange });

	useEffect(() => {
		if (host.current === null) return;
		const view = new EditorView({
			parent: host.current,
			state: EditorState.create({
				doc: latest.current.initial,
				extensions: [
					history(),
					keymap.of([...defaultKeymap, ...historyKeymap]),
					EditorView.lineWrapping,
					EditorView.perLineTextDirection.of(true),
					hint(placeholder),
					EditorView.contentAttributes.of({ "aria-label": label, dir: "auto" }),
					EditorView.updateListener.of((update) => {
						if (update.docChanged) latest.current.onChange(update.state.doc.toString());
					}),
					LOOK,
				],
			}),
		});
		return () => view.destroy();
	}, [label, placeholder]);

	return <div ref={host} />;
}

/**
 * The editor as the page's text, in light and dark alike through the theme's CSS variables:
 * DESIGN.md's body-lg (16px on 28px lines here, a reading measure) in the body colour, nothing
 * around it, and room below to keep writing.
 */
const LOOK = EditorView.theme({
	"&": { backgroundColor: "transparent", color: "var(--body)", fontSize: "16px" },
	"&.cm-focused": { outline: "none" },
	".cm-scroller": { fontFamily: "var(--font-sans)", lineHeight: "28px" },
	".cm-content": { caretColor: "var(--ink)", padding: "0", minHeight: "24rem" },
	".cm-line": { padding: "0" },
	".cm-placeholder": { color: "var(--faint)" },
	"&.cm-focused .cm-selectionBackground, .cm-selectionBackground": {
		backgroundColor: "var(--link-soft)",
	},
});
