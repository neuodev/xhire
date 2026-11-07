"use client";

import { EditorView } from "@codemirror/view";
import { useSessionContext } from "@livekit/components-react";
import {
	CODE_TOPIC,
	HIGHLIGHT_TOPIC,
	HighlightSchema,
	READ_CODE_METHOD,
	safe,
} from "@xhire/common";
import { type Code, CodeSchema, type EditorCode } from "@xhire/db/schemas";
import { CodeXml } from "lucide-react";
import { useTranslations } from "next-intl";
import { type RefObject, useEffect, useRef, useState } from "react";

import { track } from "@/analytics/client";
import type { Autosave } from "@/components/call/autosave";
import { Pane } from "@/components/call/pane";
import { CopyCode } from "@/components/common/copy";
import { Select } from "@/components/common/select";
import { LANGUAGES } from "@/editor/code";
import { buildCodeExtensions } from "@/editor/mirror";
import { languageMode, loadModes } from "@/editor/modes";
import { buildHighlightSpec, PRESENCE, snapshotted } from "@/editor/presence";
import { readSelectedLines } from "@/editor/selection";
import { useData } from "@/hooks/data";
import { useLatest } from "@/hooks/latest";

/** The languages candidates code in, as the language menu offers them. */
const OPTIONS = LANGUAGES.filter(({ id }) => CodeSchema.shape.language.safeParse(id).success).map(
	({ id, label }) => ({ value: id, label }),
);

/**
 * The candidate's code in the technical interview, filling its pane, in the language picked from
 * the pane's header. Every change goes to `autosave`, whose code it starts from each time it
 * mounts, so a rejoined call shows the code as it was. Each snapshot and language picked also goes
 * to the agent (useCodeStream), which reads the code as it is on screen when it needs it
 * (useCodeReading), and can highlight its lines (useHighlights).
 */
export function CodeEditor({ autosave }: { autosave: Autosave }) {
	const t = useTranslations("call");
	const editor = useTranslations("editor");
	const view = useRef<EditorView>(null);
	const [code, setCode] = useState(autosave.code);
	useCodeStream(autosave, view);
	useCodeReading(view, code.language);
	useHighlights(view);
	const host = useRef<HTMLDivElement>(null);
	const language = code.language;
	const label = t("code");

	/** The editor, made again for each language so undo stays within it. */
	useEffect(() => {
		if (host.current === null) return;
		const opened = new EditorView({
			parent: host.current,
			doc: autosave.code.code,
			extensions: [
				buildCodeExtensions(language, label),
				PRESENCE,
				EditorView.updateListener.of((update) => {
					if (!update.docChanged) return;
					const changed = { language, code: update.state.doc.toString() };
					autosave.change(changed);
					setCode(changed);
				}),
			],
		});
		view.current = opened;
		return () => opened.destroy();
	}, [autosave, language, label]);

	/**
	 * Opens the language picked, once its colouring is fetched (modes.ts), so the editor is made
	 * coloured; one that fails to come opens all the same, as plain text.
	 */
	async function pick(value: string | null) {
		const picked = CodeSchema.shape.language.safeParse(value);
		if (!picked.success || picked.data === language) return;
		track("code-language-changed", { language: picked.data });
		await safe(loadModes([languageMode(picked.data)]));
		const opened = autosave.codeIn(picked.data);
		autosave.change(opened);
		setCode(opened);
	}

	return (
		<Pane
			label={label}
			icon={CodeXml}
			actions={
				<>
					<Select
						value={language}
						options={OPTIONS}
						onChange={(value) => void pick(value)}
						searchable
						look="property"
						aria-label={editor("language")}
						track="code-language"
					/>
					<CopyCode code={code.code} />
				</>
			}
			className="min-h-0 flex-1"
		>
			<div ref={host} dir="ltr" className="min-h-0 min-w-0 flex-1" />
		</Pane>
	);
}

/**
 * Sends the agent the code at each snapshot and language picked (CODE_TOPIC), and tells the editor,
 * as the agent's line numbers count from it. A failed send needs no retry: the next snapshot sends
 * the whole code, and the server keeps it for an agent that joins later.
 */
function useCodeStream(autosave: Autosave, view: RefObject<EditorView | null>): void {
	const session = useSessionContext();
	const room = session.room;
	useEffect(
		() =>
			autosave.subscribe((code) => {
				view.current?.dispatch({ effects: snapshotted.of() });
				void safe(() =>
					room.localParticipant.sendText(JSON.stringify(code), { topic: CODE_TOPIC }),
				);
			}),
		[autosave, room, view],
	);
}

/**
 * Answers the agent's READ_CODE_METHOD with the editor as it is on screen now (EditorCodeSchema):
 * its code, the language picked and the lines selected, as the snapshots on CODE_TOPIC wait for
 * typing to stop. Before the editor is made, the call fails, and the agent reads the last snapshot.
 *   "function findSum…" in TypeScript, lines 4 to 9 selected
 *   → { language: "typescript", code: "function findSum…", selection: { start: 4, end: 9 } }
 */
function useCodeReading(view: RefObject<EditorView | null>, language: Code["language"]): void {
	const session = useSessionContext();
	const room = session.room;
	const picked = useLatest(language);
	useEffect(() => {
		room.registerRpcMethod(READ_CODE_METHOD, async () => {
			const editor = view.current;
			if (editor === null) throw new Error("The editor is not open yet");
			const answer: EditorCode = {
				language: picked.current,
				code: editor.state.doc.toString(),
				selection: readSelectedLines(editor.state),
			};
			return JSON.stringify(answer);
		});
		return () => room.unregisterRpcMethod(READ_CODE_METHOD);
	}, [room, view]);
}

/** Draws the lines the agent highlights (HIGHLIGHT_TOPIC) in the editor. */
function useHighlights(view: RefObject<EditorView | null>): void {
	const t = useTranslations("call");
	const session = useSessionContext();
	useData({
		room: session.room,
		topic: HIGHLIGHT_TOPIC,
		schema: HighlightSchema,
		onMessage: (lines) => {
			const editor = view.current;
			if (editor === null) return;
			editor.dispatch(buildHighlightSpec(editor.state, lines, t("interviewer")));
		},
	});
}
