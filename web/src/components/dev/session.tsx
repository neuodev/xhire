"use client";

import { Dialog } from "@base-ui/react/dialog";
import type { SessionId } from "@xhire/common";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { z } from "zod";

import { Button } from "@/components/common/button";
import { dialogBackdrop } from "@/components/common/dialog";
import { Tooltip } from "@/components/common/tooltip";
import { useCommand, useDevTools } from "@/components/dev/commands";
import {
	ContentSkeleton,
	CopyAll,
	DownloadAll,
	Failed,
	INSPECTOR_HEAD,
	INSPECTOR_TITLE,
	JSON_TYPE,
	TREE_OPEN,
	useLoaded,
} from "@/components/dev/inspector";
import { FoldAll, Json, useFold } from "@/components/dev/json";
import { type AgentInspection, inspectAgent } from "@/server/agent";

/**
 * Development only: the agent session on screen as raw JSON, over the page, opened by the command
 * palette's (⌘K) "Inspect the agent session", wherever a conversation shows (the agent's page,
 * its panel beside another page), as the inspector (dev/inspector.tsx) shows an application.
 * Three views of it, read again each time it opens:
 *   messages  the messages the model was last sent, as the engine sent them (its latest request's
 *             `messages`): what it read, tool results' outputs and all, never their display
 *   request   that whole request: the system prompt, the tools and the messages
 *   events    every block D1 keeps of the session, in order, each tool result's display too
 */
export function SessionInspector({ sessionId }: { sessionId: SessionId }) {
	const devTools = useDevTools();
	if (!devTools) return null;
	return <Panel sessionId={sessionId} />;
}

/** What the inspector shows: one of the session's views (see SessionInspector). */
type View = "messages" | "request" | "events";

/** The views, in the order their tabs show. */
const VIEWS: View[] = ["messages", "request", "events"];

function Panel({ sessionId }: { sessionId: SessionId }) {
	const t = useTranslations("inspect.session");
	const [open, setOpen] = useState(false);
	useCommand({
		id: "inspect-agent-session",
		section: "inspect",
		label: t("command"),
		run: () => setOpen(true),
	});
	return (
		<Dialog.Root open={open} onOpenChange={setOpen}>
			<Dialog.Portal>
				<Dialog.Backdrop className={dialogBackdrop} />
				<Dialog.Popup className="fixed inset-x-0 top-[5vh] z-50 mx-auto flex h-[90vh] w-[min(64rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-md border border-hairline bg-canvas-elevated text-ink outline-none">
					<header className={INSPECTOR_HEAD}>
						<Dialog.Title className={INSPECTOR_TITLE}>{t("title")}</Dialog.Title>
						<Dialog.Close
							aria-label={t("close")}
							title={t("close")}
							render={<Button variant="ghost" size="icon-sm" track="close-session-inspector" />}
						>
							<X className="size-3.5" />
						</Dialog.Close>
					</header>
					<Body sessionId={sessionId} />
				</Dialog.Popup>
			</Dialog.Portal>
		</Dialog.Root>
	);
}

/**
 * The session, read each time the inspector opens (its content mounts on opening): its views'
 * tabs, then the one picked, the messages to start with.
 */
function Body({ sessionId }: { sessionId: SessionId }) {
	const [view, setView] = useState<View>("messages");
	const inspection = useLoaded(sessionId, inspectAgent);
	return (
		<div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-5">
			<div className="flex gap-1">
				{VIEWS.map((each) => (
					<ViewTab key={each} view={each} picked={each === view} onPick={() => setView(each)} />
				))}
			</div>
			<Loaded inspection={inspection} view={view} sessionId={sessionId} />
		</div>
	);
}

/** A view's tab, what it shows explained in its tooltip (inspect.session.about). */
function ViewTab({ view, picked, onPick }: { view: View; picked: boolean; onPick(): void }) {
	const t = useTranslations("inspect.session");
	return (
		<Tooltip content={t(`about.${view}`)}>
			<Button variant="ghost" track="inspect-session-view" aria-pressed={picked} onClick={onPick}>
				{t(`views.${view}`)}
			</Button>
		</Tooltip>
	);
}

/** The view picked, once the session is read: its lines while it is, why it failed if it did. */
function Loaded({
	inspection,
	view,
	sessionId,
}: {
	inspection: ReturnType<typeof useLoaded<AgentInspection>>;
	view: View;
	sessionId: SessionId;
}) {
	const t = useTranslations("inspect");
	if (inspection.state === "loading") return <ContentSkeleton label={t("loading")} />;
	if (inspection.state === "failed") return <Failed message={inspection.message} />;
	return <Tree key={view} value={shownIn(inspection.value, view)} name={`${sessionId}-${view}`} />;
}

/** A request's messages, the rest of it left unread. */
const MessagesSchema = z.looseObject({ messages: z.array(z.unknown()) });

/**
 * What a view shows of the session: the latest request's messages, that request whole, or the
 * events; null for a view of a request the session has not sent yet (no turn so far).
 */
function shownIn({ events, request }: AgentInspection, view: View): unknown {
	if (view === "events") return events;
	if (request === null) return null;
	if (view === "request") return request.value;
	const sent = MessagesSchema.safeParse(request.value);
	if (!sent.success) return null;
	return sent.data.messages;
}

/**
 * A view as a tree that folds, its actions (fold, copy, download) at the end of its first row; it
 * saves as the session's id and the view's: 0b6f…-messages.json. Nothing shown says so.
 */
function Tree({ value, name }: { value: unknown; name: string }) {
	const t = useTranslations("inspect.session");
	const fold = useFold(TREE_OPEN);
	if (value === null) return <p className="text-body-md text-body">{t("none")}</p>;
	const saved = { name: `${name}.json`, text: JSON.stringify(value, null, 2), type: JSON_TYPE };
	return (
		<Json
			value={value}
			fold={fold}
			actions={
				<>
					<FoldAll value={value} fold={fold} />
					<CopyAll saved={saved} />
					<DownloadAll saved={saved} />
				</>
			}
		/>
	);
}
