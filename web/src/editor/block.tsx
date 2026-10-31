"use client";

import type { Node } from "@tiptap/pm/model";
import {
	type Editor,
	NodeViewContent,
	NodeViewWrapper,
	type ReactNodeViewProps,
	useEditorState,
} from "@tiptap/react";
import { cx } from "class-variance-authority";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { z } from "zod";

import {
	CODE_BODY,
	CODE_CORNER,
	CODE_FRAME,
	CODE_TEXT,
	CodeBlock,
	LineNumbers,
} from "@/components/common/code";
import { CopyCode } from "@/components/common/copy";
import { Select } from "@/components/common/select";
import {
	isReady,
	LANGUAGES,
	type Language,
	languageOf,
	load,
	subscribe,
	tokensOf,
} from "@/editor/code";

/**
 * A code block, written and read: in the editor, the block's frame with its language picked from
 * its corner, or filling the code editor bare, highlighted as it is typed (the editor's highlight
 * plugin, editor/code.ts); outside it (Markdown), the same block read-only (CodeBlock).
 */

/** Every language, as the menu offers them; "Plain text" is the menu's empty choice. */
export const LANGUAGE_OPTIONS = LANGUAGES.map(({ id, label }) => ({ value: id, label }));

/** The language a code block names after its fence; null for none, or one we do not know. */
export function languageIn(node: Node): Language | null {
	const named = z.string().nullable().safeParse(node.attrs.language);
	if (!named.success) return null;
	return languageOf(named.data);
}

/**
 * The code editor's block (CODE_EXTENSIONS): its whole document, without a frame or corner (its
 * pane's header holds them, components/call/code.tsx), its code reaching the bottom so a click
 * below the last line lands in it.
 */
export function FillingCode({ node }: ReactNodeViewProps) {
	return (
		<NodeViewWrapper dir="ltr" className="flex flex-col text-start">
			<CodeBody node={node} className="flex-1" />
		</NodeViewWrapper>
	);
}

/**
 * A code block in the editor: in its corner, a menu to search and pick its language or clear it
 * back to plain text, and a copy button, shown while it is edited; then its code.
 */
export function EditableCode({ editor, node, getPos, updateAttributes }: ReactNodeViewProps) {
	const t = useTranslations("editor");
	const language = languageIn(node);
	const editing = useEditorState({ editor, selector: () => holdsCaret(editor, node, getPos()) });
	return (
		<NodeViewWrapper dir="ltr" data-editing={editing} className={CODE_FRAME}>
			<div contentEditable={false} className={CODE_CORNER}>
				<Select
					value={language === null ? null : language.id}
					options={LANGUAGE_OPTIONS}
					onChange={(id) => updateAttributes({ language: id })}
					placeholder={{ label: t("plainText") }}
					clearable
					searchable
					aria-label={t("language")}
				/>
				<CopyCode code={node.textContent} />
			</div>
			<CodeBody node={node} />
		</NodeViewWrapper>
	);
}

/**
 * The block's code beside its line numbers. The numbers are not text, so the caret never lands
 * in them.
 */
function CodeBody({ node, className }: { node: Node; className?: string }) {
	return (
		<div className={cx(CODE_BODY, className)}>
			<LineNumbers code={node.textContent} />
			<pre className={CODE_TEXT}>
				<NodeViewContent<"code"> as="code" />
			</pre>
		</div>
	);
}

/**
 * Whether the caret, or the whole selection, is inside the block at `pos` while the editor has
 * the focus; its content runs from `pos + 1` to `pos + node.nodeSize - 1`.
 *   a block at 10 of size 6 → a caret at 11 to 15 is inside it, one at 10 or 16 is not
 */
function holdsCaret(editor: Editor, node: Node, pos: number | undefined) {
	if (!editor.isFocused || pos === undefined) return false;
	const { from, to } = editor.state.selection;
	return from > pos && to < pos + node.nodeSize;
}

/** A code block outside the editor: highlighted once its grammar loads, plain until then. */
export function ViewedCode({ code, language }: { code: string; language: Language | null }) {
	const lines = useLines(code, language);
	return <CodeBlock code={code} language={language} lines={lines} />;
}

/**
 * The code's highlighted lines, once its language's grammar is ready: it starts loading when the
 * block first shows, and the block draws again when it is. Null meanwhile, and for no language.
 * The server has none ready, so a page first renders plain and hydrates the same.
 */
function useLines(code: string, language: Language | null) {
	const ready = useSyncExternalStore(
		subscribe,
		() => language !== null && isReady(language),
		() => false,
	);
	useEffect(() => {
		if (language !== null) void load(language);
	}, [language]);
	return useMemo(() => {
		if (language === null || !ready) return null;
		return tokensOf(code, language);
	}, [code, language, ready]);
}
