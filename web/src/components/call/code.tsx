"use client";

import { EditorView } from "@codemirror/view";
import { useSessionContext } from "@livekit/components-react";
import { CODE_TOPIC, safeAsync } from "@xhire/common";
import { CodeSchema } from "@xhire/db/schemas";
import { CodeXml } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { track } from "@/analytics/client";
import type { Autosave } from "@/components/call/autosave";
import { Pane } from "@/components/call/pane";
import { CopyCode } from "@/components/common/copy";
import { Select } from "@/components/common/select";
import { LANGUAGES } from "@/editor/code";
import { codeExtensions } from "@/editor/mirror";

/** The languages candidates code in, as the language menu offers them. */
const OPTIONS = LANGUAGES.filter(({ id }) => CodeSchema.shape.language.safeParse(id).success).map(
	({ id, label }) => ({ value: id, label }),
);

/**
 * The candidate's code in the technical interview, filling its pane, in the language picked from
 * the pane's header. Every change goes to `autosave`, whose code it starts from each time it
 * mounts, so a rejoined call shows the code as it was. Each snapshot also goes to the agent
 * (useCodeStream).
 */
export function CodeEditor({ autosave }: { autosave: Autosave }) {
	const t = useTranslations("call");
	const editor = useTranslations("editor");
	useCodeStream(autosave);
	const [code, setCode] = useState(autosave.code);
	const host = useRef<HTMLDivElement>(null);
	const language = code.language;
	const label = t("code");

	/** The editor, made again for each language so undo stays within it. */
	useEffect(() => {
		if (host.current === null) return;
		const view = new EditorView({
			parent: host.current,
			doc: autosave.code.code,
			extensions: [
				codeExtensions(language, label),
				EditorView.updateListener.of((update) => {
					if (!update.docChanged) return;
					const changed = { language, code: update.state.doc.toString() };
					autosave.change(changed);
					setCode(changed);
				}),
			],
		});
		return () => view.destroy();
	}, [autosave, language, label]);

	/** Opens the language picked. */
	function pick(value: string | null) {
		const picked = CodeSchema.shape.language.safeParse(value);
		if (!picked.success || picked.data === language) return;
		track("code-language-changed", { language: picked.data });
		const opened = { language: picked.data, code: code.code };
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
						onChange={pick}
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
