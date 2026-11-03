"use client";

import type { JobId, SessionId } from "@xhire/common";
import type { AgentEvent } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";
import { type ReactNode, useRef } from "react";

import { titlesOf } from "@/components/agent/calls";
import { Composer } from "@/components/agent/composer";
import {
	ConversationContext,
	type ConversationLook,
	useConversation,
} from "@/components/agent/context";
import { type Item, itemsOf, phaseOf } from "@/components/agent/items";
import { ErrorNote, Reply, Thought, UserMessage } from "@/components/agent/message";
import { ToolCall } from "@/components/agent/tool";
import { Skeleton } from "@/components/common/skeleton";
import { SessionInspector } from "@/components/dev/session";
import { useAgentSession } from "@/hooks/agent";
import { useFollow } from "@/hooks/follow";
import type { AgentRead } from "@/server/agent";

/**
 * A session with our agent, embeddable anywhere (its page, and a job's): the conversation as a
 * quiet column, as Linear lays out its agent's, then the box to write in, pinned under it. The
 * recruiter's messages sit on soft grey blocks at the end of the line; the agent's replies run
 * across the column, its thinking folded under a line, its tool calls worded as sentences. The
 * page each message was written on goes to the agent with it, and shows nowhere. It grows to fill
 * the space it is put in.
 *
 * `initial` is what D1 had as the page rendered: null for a session its first message starts,
 * which shows `empty` until then. `jobId` is the job the page is about, sent with every message
 * so the agent knows what "this job" means. `onStart` hears of a new session once it starts;
 * `onSaved`, of the events D1 has kept since the page last read it. `look` is roomy on the agent's
 * page, compact in the panel (ConversationLook).
 */
export function Conversation({
	sessionId,
	initial,
	jobId,
	onStart,
	onSaved,
	empty,
	look = "page",
}: {
	sessionId: SessionId;
	initial: AgentRead | null;
	jobId: JobId | null;
	onStart?: (sessionId: SessionId) => void;
	onSaved?: (events: AgentEvent[]) => void;
	empty?: ReactNode;
	look?: ConversationLook;
}) {
	const session = useAgentSession({ sessionId, initial, jobId, onStart, onSaved });
	const items = itemsOf(session);
	const conversation = { session, items, phase: phaseOf(items), titles: titlesOf(items), look };
	return (
		<ConversationContext value={conversation}>
			<div className={COLUMNS[look]}>
				<Empty>{empty}</Empty>
				<Timeline />
				<Composer />
			</div>
			<SessionInspector sessionId={sessionId} />
		</ConversationContext>
	);
}

/**
 * The column in each look: on the page centred and at most 768px wide, inset 24px; in the panel
 * its whole width, inset 16px, in line with the panel's head.
 */
const COLUMNS: Record<ConversationLook, string> = {
	page: "mx-auto flex w-full max-w-3xl flex-1 flex-col px-6",
	panel: "flex w-full flex-1 flex-col px-4",
};

/**
 * The timeline's spacing in each look: 16px between items and 24px above and below on the page;
 * 12px and 16px in the panel.
 */
const TIMELINES: Record<ConversationLook, string> = {
	page: "flex flex-1 flex-col gap-4 py-6",
	panel: "flex flex-1 flex-col gap-3 py-4",
};

/** What fills the column before the first message: the page's own (a greeting, the history). */
function Empty({ children }: { children: ReactNode }) {
	const { items } = useConversation();
	if (items.length > 0) return null;
	return <div className="flex flex-1 flex-col">{children}</div>;
}

/** The conversation, item by item, then the agent at work; it follows the end as it grows. */
function Timeline() {
	const t = useTranslations("agent");
	const { items, look } = useConversation();
	const end = useRef<HTMLLIElement>(null);
	useFollow({ end, size: sizeOf(items), sent: sentOf(items) });
	if (items.length === 0) return null;
	return (
		<ol aria-label={t("conversation")} className={TIMELINES[look]}>
			{items.map((item) => (
				<Entry key={item.id} item={item} />
			))}
			<Working />
			<li ref={end} aria-hidden />
		</ol>
	);
}

/**
 * How far the conversation has grown, so each new thing in it counts: its items; each call's
 * result and decision, which come into an item already there (a diff, the approve and decline
 * card answered); and the text of the last item, which grows as it is written.
 *   [user, call with result, reply "Done" being written] → 3 + 1 + 4 = 8
 */
function sizeOf(items: Item[]): number {
	const answered = items.filter((item) => item.kind === "tool" && item.result !== null).length;
	const decided = items.filter((item) => item.kind === "tool" && item.decision !== null).length;
	const last = items.at(-1);
	const writing = last !== undefined && "text" in last ? last.text.length : 0;
	return items.length + answered + decided + writing;
}

/**
 * How many messages the recruiter has sent: one more each time they send, which brings the view
 * back to the end (useFollow).
 */
function sentOf(items: Item[]): number {
	return items.filter((item) => item.kind === "user").length;
}

/** One item of the conversation, drawn as its kind is. */
function Entry({ item }: { item: Item }) {
	if (item.kind === "user") return <UserMessage text={item.text} pending={item.pending} />;
	if (item.kind === "reply") return <Reply text={item.text} />;
	if (item.kind === "thought") return <Thought text={item.text} writing={item.writing} />;
	if (item.kind === "tool") return <ToolCall call={item} />;
	return <ErrorNote reason={item.reason} />;
}

/**
 * The agent's answer on its way, while nothing of it shows yet: a few lines in a reply's shape.
 * Once it writes, or a call runs, those show instead. It is `relative`, so its words for screen
 * readers (sr-only, positioned absolutely) are placed in it, not against the page at the foot of
 * the scrolled conversation, where they would stretch the page past the screen.
 */
function Working() {
	const t = useTranslations("agent");
	const { items, phase } = useConversation();
	const last = items.at(-1);
	if (phase !== "working" || last === undefined || showsWork(last)) return null;
	return (
		<li role="status" className="relative flex flex-col gap-2">
			<span className="sr-only">{t("working")}</span>
			<Skeleton className="h-4 w-3/4" />
			<Skeleton className="h-4 w-1/2" />
		</li>
	);
}

/** Whether the item shows the agent at work itself: text being written, or a call running. */
function showsWork(item: Item): boolean {
	if (item.kind === "reply" || item.kind === "thought") return item.writing;
	return item.kind === "tool" && item.result === null;
}
