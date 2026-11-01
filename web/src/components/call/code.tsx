"use client";

import { useSessionContext } from "@livekit/components-react";
import {
	type Editor,
	EditorContent,
	type JSONContent,
	useEditor,
	useEditorState,
} from "@tiptap/react";
import { CODE_TOPIC, safeAsync } from "@xhire/common";
import { type Code, CodeSchema } from "@xhire/db/schemas";
import { CodeXml } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect } from "react";

import { track } from "@/analytics/client";
import type { Autosave } from "@/components/call/autosave";
import { Pane } from "@/components/call/pane";
import { CopyCode } from "@/components/common/copy";
import { Select } from "@/components/common/select";
import { LANGUAGE_OPTIONS } from "@/editor/block";
import { CODE_EXTENSIONS } from "@/editor/extensions";

/** The languages candidates code in, as the language menu offers them. */
const OPTIONS = LANGUAGE_OPTIONS.filter(
	({ value }) => CodeSchema.shape.language.safeParse(value).success,
);

/**
 * The candidate's code in the technical interview, filling its pane, highlighted as they type, in
 * the language picked from the pane's header. Every change goes to `autosave`, whose code it
 * starts from each time it mounts, so a rejoined call shows the code as it was. Each snapshot also
 * goes to the agent (useCodeStream).
 */
export function CodeEditor({ autosave }: { autosave: Autosave }) {
	const t = useTranslations("call");
	useCodeStream(autosave);
	const editor = useEditor({
		extensions: CODE_EXTENSIONS,
		content: documentOf(autosave.code),
		// Rendered on the server first; the editor only exists in the browser.
		immediatelyRender: false,
		editorProps: {
			attributes: {
				"aria-label": t("code"),
				class: "flex flex-1 flex-col focus:outline-none *:flex-1",
			},
		},
		onUpdate: ({ editor }) => {
			const code = codeOf(editor);
			/**
			 * A pasted block may bring a language the interview doesn't offer, or none: the block
			 * gets the last one back, and the update that follows saves it.
			 */
			if (code === null) {
				editor.commands.updateAttributes("codeBlock", { language: autosave.code.language });
				return;
			}
			if (code.language !== autosave.code.language)
				track("code-language-changed", { language: code.language });
			autosave.change(code);
		},
	});
	return (
		<Pane
			label={t("code")}
			icon={CodeXml}
			actions={<Actions editor={editor} />}
			className="min-h-0 flex-1"
		>
			<EditorContent
				editor={editor}
				className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto"
			/>
		</Pane>
	);
}

/**
 * Sends the agent the code at each snapshot (CODE_TOPIC). A failed send needs no retry: the next
 * snapshot sends the whole code, and the server keeps it for an agent that joins later.
 */
function useCodeStream(autosave: Autosave): void {
	const session = useSessionContext();
	const room = session.room;
	useEffect(
		() =>
			autosave.subscribe((code) => {
				void safeAsync(() =>
					room.localParticipant.sendText(JSON.stringify(code), { topic: CODE_TOPIC }),
				);
			}),
		[autosave, room],
	);
}

/** The pane's language menu and copy button, once the editor exists: in the browser only. */
function Actions({ editor }: { editor: Editor | null }) {
	if (editor === null) return null;
	return <EditorActions editor={editor} />;
}

/**
 * The code's language, picked from a menu as a property's value, then a button copying the code.
 * Picking a language sets the block's, which the editor's update saves.
 */
function EditorActions({ editor }: { editor: Editor }) {
	const t = useTranslations("editor");
	const code = useEditorState({ editor, selector: ({ editor }) => codeOf(editor) });
	if (code === null) return null;
	return (
		<>
			<Select
				value={code.language}
				options={OPTIONS}
				onChange={(language) => editor.commands.updateAttributes("codeBlock", { language })}
				searchable
				look="property"
				aria-label={t("language")}
				track="code-language"
			/>
			<CopyCode code={code.code} />
		</>
	);
}

/** The editor's document: the code as its one block. ProseMirror keeps no empty text. */
function documentOf({ language, code }: Code): JSONContent {
	const text = code === "" ? [] : [{ type: "text", text: code }];
	return { type: "doc", content: [{ type: "codeBlock", attrs: { language }, content: text }] };
}

/** The code the editor holds: its one block's text and language; null in a language not offered. */
function codeOf(editor: Editor): Code | null {
	const block = editor.state.doc.firstChild;
	if (block === null) throw new Error("The code editor should hold its code block");
	const language = CodeSchema.shape.language.safeParse(block.attrs.language);
	if (!language.success) return null;
	return { language: language.data, code: block.textContent };
}
