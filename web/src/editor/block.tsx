"use client";

import type { Node } from "@tiptap/pm/model";
import {
	type Editor,
	NodeViewContent,
	NodeViewWrapper,
	type ReactNodeViewProps,
	useEditorState,
} from "@tiptap/react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { z } from "zod";

import {
	CODE_BODY,
	CODE_CORNER,
	CODE_TEXT,
	CodeBlock,
	codeFrame,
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
 * its corner, highlighted as it is typed (the editor's highlight plugin, editor/code.ts); outside
 * it (Markdown), the same block read-only (CodeBlock).
 */

/** Every language, as the menu offers them; "Plain text" is the menu's empty choice. */
const OPTIONS = LANGUAGES.map(({ id, label }) => ({ value: id, label }));

/** The language a code block names after its fence; null for none, or one we do not know. */
export function languageIn(node: Node): Language | null {
	const named = z.string().nullable().safeParse(node.attrs.language);
	if (!named.success) return null;
	return languageOf(named.data);
}

/**
 * A code block in the editor: in its corner, a menu to search and pick its language or clear it
 * back to plain text, and a copy button; then the code beside its line numbers. Neither is text,
 * so the caret never lands in them.
 */
export function EditableCode({ editor, node, getPos, updateAttributes }: ReactNodeViewProps) {
	const t = useTranslations("editor");
	const language = languageIn(node);
	const editing = useEditorState({ editor, selector: () => holdsCaret(editor, node, getPos()) });
	return (
		<NodeViewWrapper dir="ltr" data-editing={editing} className={codeFrame()}>
			<div contentEditable={false} className={CODE_CORNER}>
				<Select
					value={language === null ? null : language.id}
					options={OPTIONS}
					onChange={(id) => updateAttributes({ language: id })}
					placeholder={{ label: t("plainText") }}
					clearable
					searchable
					aria-label={t("language")}
				/>
				<CopyCode code={node.textContent} />
			</div>
			<div className={CODE_BODY}>
				<LineNumbers code={node.textContent} />
				<pre className={CODE_TEXT}>
					<NodeViewContent<"code"> as="code" />
				</pre>
			</div>
		</NodeViewWrapper>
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
export function ViewedCode({
	code,
	language,
	start,
	bare,
}: {
	code: string;
	language: Language | null;
	/** The first line's number, for lines out of a longer file. */
	start?: number;
	/** Whether a card around it frames it instead. */
	bare?: boolean;
}) {
	const lines = useLines(code, language);
	return <CodeBlock code={code} language={language} lines={lines} start={start} bare={bare} />;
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
