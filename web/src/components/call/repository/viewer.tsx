"use client";

import { openSearchPanel } from "@codemirror/search";
import { EditorView } from "@codemirror/view";
import { EDITOR_TOPIC, type RepositoryFile, type RepositoryHighlight } from "@xhire/common";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";

import { track } from "@/analytics/client";
import { FindBar, useFindBar } from "@/components/call/repository/find";
import { fileSize } from "@/components/candidates/cv";
import { buildViewerExtensions } from "@/editor/mirror";
import { buildHighlightSpec, PRESENCE } from "@/editor/presence";
import { useLatest } from "@/hooks/latest";
import { useSendToAgent } from "@/hooks/send";
import { readExtension, readPreview } from "@/repository/preview";
import { readRepositoryView } from "@/repository/view";

/** How long the candidate must stop moving before the agent is told where they are, in ms. */
const REPORT_PAUSE_MS = 500;

/**
 * The file on screen, as its kind shows it; nothing with no file open. `finds` counts the times
 * the candidate asked to find in it from the pane's header: each one more opens the find bar.
 */
export function RepositoryViewer({
	file,
	highlight,
	finds,
}: {
	file: RepositoryFile | null;
	highlight: RepositoryHighlight | null;
	finds: number;
}) {
	if (file === null) return <Empty />;
	return <Preview key={file.path} file={file} highlight={highlight} finds={finds} />;
}

/** What the pane says with no file open. */
function Empty() {
	const t = useTranslations("call.repository");
	return <Message text={t("empty")} />;
}

/** A line in the middle of the pane, in place of a file it cannot show. */
function Message({ text }: { text: string }) {
	return <p className="m-auto p-6 text-center text-body-sm text-mute">{text}</p>;
}

/** The file as text, an image, or its name and size when it is binary or too large to show. */
function Preview({
	file,
	highlight,
	finds,
}: {
	file: RepositoryFile;
	highlight: RepositoryHighlight | null;
	finds: number;
}) {
	const t = useTranslations("call.repository");
	const locale = useLocale();
	const preview = useMemo(() => readPreview(file), [file]);
	const size = fileSize(file.bytes.length);
	const about = {
		path: file.path,
		size: new Intl.NumberFormat(locale, size.options).format(size.value),
	};
	if (preview.kind === "text")
		return <TextFile path={file.path} text={preview.text} highlight={highlight} finds={finds} />;
	if (preview.kind === "image") return <ImageFile file={file} type={preview.type} />;
	if (preview.kind === "too-large") return <Message text={t("tooLarge", about)} />;
	return <Message text={t("binary", about)} />;
}

/** An image of the repository, drawn from its bytes, its address freed once it leaves the screen. */
function ImageFile({ file, type }: { file: RepositoryFile; type: string }) {
	const [source, setSource] = useState<string | null>(null);
	useEffect(() => {
		const url = URL.createObjectURL(new Blob([Uint8Array.from(file.bytes)], { type }));
		setSource(url);
		return () => URL.revokeObjectURL(url);
	}, [file, type]);
	if (source === null) return null;
	return (
		<div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-6">
			<BlobImage source={source} path={file.path} />
		</div>
	);
}

/** The image at a local Blob's address; an <img> also keeps an SVG's scripts from running. */
function BlobImage({ source, path }: { source: string; path: string }) {
	// biome-ignore lint/performance/noImgElement: a local Blob, which next/image cannot load
	return <img src={source} alt={path} className="max-h-full max-w-full object-contain" />;
}

/**
 * A text file, read-only, its lines left to right in Arabic too. The lines the agent highlights are
 * selected with its name beside them and centred (presence.ts), each time it highlights them, and a
 * selection the candidate makes is counted, never its text. ⌘F finds in it (find.tsx).
 */
function TextFile({
	path,
	text,
	highlight,
	finds,
}: {
	path: string;
	text: string;
	highlight: RepositoryHighlight | null;
	finds: number;
}) {
	const t = useTranslations("call");
	const label = t("repository.label", { path });
	const interviewer = t("interviewer");
	const host = useRef<HTMLDivElement>(null);
	const view = useRef<EditorView>(null);
	const latestSend = useLatest(useSendToAgent(EDITOR_TOPIC));
	const find = useFindBar();

	/** The editor, made once for the file, which `key` on Preview remakes for another. */
	useEffect(() => {
		if (host.current === null) return;
		const extension = readExtension(path);
		let waiting: ReturnType<typeof setTimeout> | undefined;

		/**
		 * Tells the agent what they are looking at, once they pause, when it can hear it (hooks/send.ts): one
		 * missed, or failed, needs no retry, as the next look says where they are.
		 */
		function reportView(editor: EditorView) {
			clearTimeout(waiting);
			waiting = setTimeout(() => {
				const seen = readRepositoryView({ path, state: editor.state, viewport: editor.viewport });
				void latestSend.current(JSON.stringify(seen));
			}, REPORT_PAUSE_MS);
		}

		const opened = new EditorView({
			parent: host.current,
			doc: text,
			extensions: [
				buildViewerExtensions(path, label),
				find.extension,
				PRESENCE,
				EditorView.domEventHandlers({
					mouseup: (_event, editor) => {
						if (!editor.state.selection.main.empty) track("code-selected", { extension });
					},
				}),
				EditorView.updateListener.of((update) => {
					if (update.viewportChanged || update.selectionSet) reportView(update.view);
				}),
			],
		});
		view.current = opened;
		track("code-opened", { extension });
		reportView(opened);
		return () => {
			clearTimeout(waiting);
			opened.destroy();
		};
	}, [path, text, label, find.extension]);

	/** The agent's highlight, when it is in this file, drawn and centred anew each time it makes it. */
	useEffect(() => {
		const editor = view.current;
		if (editor === null || highlight === null || highlight.path !== path) return;
		editor.dispatch(buildHighlightSpec(editor.state, highlight, interviewer));
		if (highlight.start > editor.state.doc.lines) return;
		const position = editor.state.doc.line(highlight.start).from;
		editor.dispatch({ effects: EditorView.scrollIntoView(position, { y: "center" }) });
	}, [highlight, path, interviewer]);

	/**
	 * Opens the find bar each time the header asks once more: 2 → 3 opens it. The count it opened
	 * with is no ask, so opening another file, which remakes this one, leaves the bar closed.
	 */
	const seen = useRef(finds);
	useEffect(() => {
		if (finds === seen.current || view.current === null) return;
		seen.current = finds;
		openSearchPanel(view.current);
	}, [finds]);

	return (
		<>
			<div ref={host} dir="ltr" className="min-h-0 min-w-0 flex-1 overflow-hidden" />
			<FindBar bar={find.bar} />
		</>
	);
}
