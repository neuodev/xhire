"use client";

import type { Node } from "@tiptap/pm/model";
import { NodeViewContent, NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import { cx } from "class-variance-authority";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { z } from "zod";

import { CODE_FRAME, CODE_HEAD, CODE_TEXT, CodeBlock } from "@/components/common/code";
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
 * A code block in the editor: its language in the corner, a menu to search and pick another or
 * clear it back to plain text, and the code under it. The corner is not text, so the caret never
 * lands in it.
 */
export function EditableCode({ node, updateAttributes }: ReactNodeViewProps) {
	const t = useTranslations("editor");
	const language = languageIn(node);
	return (
		<NodeViewWrapper dir="ltr" className={CODE_FRAME}>
			<div contentEditable={false} className={cx(CODE_HEAD, "px-1")}>
				<Select
					value={language === null ? null : language.id}
					options={OPTIONS}
					onChange={(id) => updateAttributes({ language: id })}
					placeholder={{ label: t("plainText") }}
					clearable
					searchable
					look="property"
					size="sm"
					aria-label={t("language")}
				/>
			</div>
			<pre className={CODE_TEXT}>
				<NodeViewContent<"code"> as="code" />
			</pre>
		</NodeViewWrapper>
	);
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
