"use client";

import { EditorView } from "@codemirror/view";
import { useAgent, useSessionContext } from "@livekit/components-react";
import { CODE_TOPIC, CodeHighlightSchema, HIGHLIGHT_TOPIC, safe } from "@xhire/common";
import { type Code, CodeSchema, type EditorCode, MAX_CODE_LENGTH } from "@xhire/db/schemas";
import type { Room as LiveKitRoom } from "livekit-client";
import { CodeXml } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { type RefObject, useEffect, useRef, useState } from "react";

import { track } from "@/analytics/client";
import type { Autosave } from "@/components/call/autosave";
import { Pane } from "@/components/call/pane";
import { CopyCode } from "@/components/common/copy";
import { Select } from "@/components/common/select";
import { LANGUAGES } from "@/editor/code";
import { limitLength } from "@/editor/limit";
import { buildCodeExtensions } from "@/editor/mirror";
import { languageMode, loadModes } from "@/editor/modes";
import { buildCodeHighlightSpec, PRESENCE, streamed } from "@/editor/presence";
import { readSelectedLines } from "@/editor/selection";
import { CodeStream } from "@/editor/stream";
import { useData } from "@/hooks/data";
import { useLatest } from "@/hooks/latest";

/** The languages candidates code in, as the language menu offers them. */
const OPTIONS = LANGUAGES.filter(({ id }) => CodeSchema.shape.language.safeParse(id).success).map(
	({ id, label }) => ({ value: id, label }),
);

/**
 * The candidate's code in the technical interview, filling its pane, in the language picked from
 * the pane's header. Every change goes to `autosave`, whose code it starts from each time it
 * mounts, so a rejoined call shows the code as it was. The editor also streams to the agent as it
 * changes (useCodeStream), which can highlight its lines (useHighlights). It holds at most
 * MAX_CODE_LENGTH characters, and says so under the code once an edit would pass them (LimitNotice).
 */
export function CodeEditor({ autosave }: { autosave: Autosave }) {
	const t = useTranslations("call");
	const editor = useTranslations("editor");
	const view = useRef<EditorView>(null);
	const [code, setCode] = useState(autosave.code);
	const [full, setFull] = useState(false);
	const stream = useCodeStream(view, code.language);
	useHighlights(view);
	const host = useRef<HTMLDivElement>(null);
	const language = code.language;
	const label = t("code");
	const wasFull = useLatest(full);

	/**
	 * The editor, made again for each language so undo stays within it. Each change of its code or
	 * selection is streamed, and so is the editor once made, so the agent hears of a language picked.
	 * An edit past MAX_CODE_LENGTH is refused and shows the notice, tracked once until the code
	 * fits again; the next change that goes through hides it.
	 */
	useEffect(() => {
		if (host.current === null) return;
		const opened = new EditorView({
			parent: host.current,
			doc: autosave.code.code,
			extensions: [
				buildCodeExtensions(language, label),
				PRESENCE,
				limitLength(MAX_CODE_LENGTH, () => {
					if (!wasFull.current) track("code-limit-reached", { language });
					setFull(true);
				}),
				EditorView.updateListener.of((update) => {
					if (update.docChanged || update.selectionSet) stream.change();
					if (!update.docChanged) return;
					const changed = { language, code: update.state.doc.toString() };
					autosave.change(changed);
					setCode(changed);
					setFull(false);
				}),
			],
		});
		view.current = opened;
		stream.change();
		return () => opened.destroy();
	}, [autosave, language, label, stream]);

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
			<LimitNotice full={full} />
		</Pane>
	);
}

/** The line under the code once an edit would take it past MAX_CODE_LENGTH: nothing until then. */
function LimitNotice({ full }: { full: boolean }) {
	const t = useTranslations("call");
	const format = useFormatter();
	if (!full) return null;
	return (
		<p
			role="status"
			className="shrink-0 border-t border-hairline px-3 py-1.5 text-body-sm text-mute"
		>
			{t("codeLimit", { max: format.number(MAX_CODE_LENGTH, { numberingSystem: "latn" }) })}
		</p>
	);
}

/**
 * Streams the editor to the agent as it changes (CODE_TOPIC, editor/stream.ts): its code, the
 * language picked and the lines selected, and marks each version sent in the editor, as the agent's
 * highlights name one. It sends nothing until an agent is ready, and the whole editor once one is,
 * as one that just joined, or joined again, has none of it.
 *
 * Never before: the editor opens as the candidate joins, before the room connects, and a send then
 * fails in a way that fails every send after it. livekit-client keeps the first wait for its
 * publisher connection (ensurePublisherConnected), "PC manager is closed" when it came too early,
 * and clears it only when that connection closes or fails, which a healthy call never does.
 *   "function findSum…" in TypeScript, lines 4 to 9 selected
 *   → { language: "typescript", code: "function findSum…", selection: { start: 4, end: 9 },
 *       version: 1_762_500_000_000 }
 */
function useCodeStream(view: RefObject<EditorView | null>, language: Code["language"]): CodeStream {
	const session = useSessionContext();
	const agent = useAgent();
	const room = useLatest(session.room);
	const picked = useLatest(language);
	/** An agent ready to hear the code: it listens once its session starts, the room connected. */
	const ready = agent.isConnected;
	const listening = useLatest(ready);
	const [stream] = useState(
		() =>
			new CodeStream({
				read: () => {
					const editor = view.current;
					if (editor === null || !listening.current) return null;
					return {
						language: picked.current,
						code: editor.state.doc.toString(),
						selection: readSelectedLines(editor.state),
					};
				},
				send: (editor) => {
					view.current?.dispatch({ effects: streamed.of(editor.version) });
					return sendCode(room.current, editor);
				},
			}),
	);

	useEffect(() => {
		if (ready) stream.resend();
	}, [ready, stream]);

	useEffect(() => () => stream.stop(), [stream]);
	return stream;
}

/**
 * Sends the editor to the agent on CODE_TOPIC, and says whether it went. A failed send is logged;
 * the stream sends it again with the next change (editor/stream.ts).
 */
async function sendCode(room: LiveKitRoom, editor: EditorCode): Promise<boolean> {
	const sent = await safe(
		room.localParticipant.sendText(JSON.stringify(editor), { topic: CODE_TOPIC }),
	);
	if (sent.errored()) console.error("could not stream the code to the agent", sent.error());
	return sent.succeeded();
}

/** Draws the lines the agent highlights (HIGHLIGHT_TOPIC) in the editor. */
function useHighlights(view: RefObject<EditorView | null>): void {
	const t = useTranslations("call");
	const session = useSessionContext();
	useData({
		room: session.room,
		topic: HIGHLIGHT_TOPIC,
		schema: CodeHighlightSchema,
		onMessage: (lines) => {
			const editor = view.current;
			if (editor === null) return;
			editor.dispatch(buildCodeHighlightSpec(editor.state, lines, t("interviewer")));
		},
	});
}
