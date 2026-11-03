"use client";

import { type JobId, newEventId, type SessionId, safe, safePromise } from "@xhire/common";
import type { AgentEvent } from "@xhire/db/schemas";
import {
	AgentStreamBatchSchema,
	type AgentStreamDraft,
	type AgentStreamMessage,
	drafted,
} from "@xhire/workflows";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import type { Sent } from "@/components/agent/items";
import { useLatest } from "@/hooks/latest";
import { type AgentRead, decideForAgent, readAgent, sendToAgent, watchAgent } from "@/server/agent";

/** How long the page waits before it connects to the stream again, in milliseconds. */
const RECONNECT_MS = 2_000;

/** One of the recruiter's sessions with our agent, as a page holds it. */
export type AgentSession = {
	/** What D1 keeps: the events. */
	events: AgentEvent[];
	/** The turn being written (the live stream's draft). */
	draft: AgentStreamDraft[];
	/** Messages sent, until D1 has them; decisions given, until D1 has them. */
	sent: Sent[];
	decided: Record<string, boolean>;
	/** What went wrong on the page's side, until the recruiter tries again. */
	failure: "send" | "decide" | null;
	/** Sends a message; true once the session has it. */
	send(text: string): Promise<boolean>;
	/** Answers a call that waits for the recruiter. */
	decide(callId: string, approved: boolean): Promise<void>;
};

/**
 * A session, as its page shows it: what D1 keeps, read when the page opens (`initial`; null for
 * a session not started yet, which its first message starts), and kept up to date from the live
 * stream: the turn as it is written, and the events each time the stream says D1 has more.
 * `jobId` is the job the page is about, sent with every message beside the page's path, so the
 * agent knows where the recruiter is (the chat shows none of it); `onStart` hears of a new
 * session once its first message is sent; `onSaved` hears of the events D1 has since the page
 * last read it, as it reads them.
 *
 * The stream is only an early view: when the page misses some of it (it connected late, its
 * connection dropped), it reads D1 again as it reconnects, and loses only the draft.
 */
export function useAgentSession({
	sessionId,
	initial,
	jobId,
	onStart,
	onSaved,
}: {
	sessionId: SessionId;
	initial: AgentRead | null;
	jobId: JobId | null;
	onStart?: (sessionId: SessionId) => void;
	onSaved?: (events: AgentEvent[]) => void;
}): AgentSession {
	const path = usePathname();
	const [read, setRead] = useState<AgentRead>(initial ?? { events: [] });
	const [draft, setDraft] = useState<AgentStreamDraft[]>([]);
	const [sent, setSent] = useState<Sent[]>([]);
	const [decided, setDecided] = useState<Record<string, boolean>>({});
	const [failure, setFailure] = useState<AgentSession["failure"]>(null);
	const [started, setStarted] = useState(initial !== null);
	const latest = useLatest({ events: read.events, draft, onSaved });

	// Reads what D1 has after the last event the page has.
	const catchUp = useCallback(async () => {
		const after = lastSeq(latest.current.events);
		const more = await safePromise(readAgent(sessionId, after));
		if (more.errored()) return;
		const { events } = more.unwrap();
		setRead((before) => joined(before, more.unwrap()));
		if (events.length > 0) latest.current.onSaved?.(events);
	}, [sessionId]);

	// A batch from the stream: the draft takes its pieces at once; a save, once D1 is read, ends
	// the drafts written so far, so the saved turn replaces its draft with nothing in between.
	const receive = useCallback(
		(data: unknown) => {
			const json = safe(() => JSON.parse(String(data)));
			if (json.errored()) return;
			const batch = AgentStreamBatchSchema.safeParse(json.unwrap());
			if (!batch.success) return;
			const pieces = batch.data.filter(isDraft);
			setDraft((before) => drafted(before, pieces));
			if (!batch.data.some((message) => message.kind === "saved")) return;
			const ended = new Set([...latest.current.draft, ...pieces].map((piece) => piece.draft));
			void catchUp().then(() =>
				setDraft((before) => before.filter((piece) => !ended.has(piece.draft))),
			);
		},
		[catchUp],
	);

	useEffect(() => {
		if (!started) return;
		return watch({ sessionId, onOpen: catchUp, onBatch: receive });
	}, [started, sessionId, catchUp, receive]);

	/** A message, with the page it is written on: the path the recruiter is at, and its job. */
	async function send(text: string): Promise<boolean> {
		const message = { id: newEventId(), text, page: { path, jobId } };
		setFailure(null);
		setSent((before) => [...before, { id: message.id, text }]);
		const done = await safePromise(sendToAgent({ sessionId, message }));
		if (done.errored()) {
			setSent((before) => before.filter((other) => other.id !== message.id));
			setFailure("send");
			return false;
		}
		if (!started) onStart?.(sessionId);
		setStarted(true);
		return true;
	}

	async function decide(callId: string, approved: boolean): Promise<void> {
		setFailure(null);
		setDecided((before) => ({ ...before, [callId]: approved }));
		const done = await safePromise(decideForAgent({ sessionId, callId, approved }));
		if (done.succeeded()) return;
		setDecided(({ [callId]: _, ...others }) => others);
		setFailure("decide");
	}

	return { ...read, draft, sent, decided, failure, send, decide };
}

/**
 * Watches the session's live stream until the returned function stops it: connects with a fresh
 * ticket, reads D1 each time it is in (`onOpen`), hands over every batch (`onBatch`), and
 * connects again a moment after the connection drops.
 */
function watch({
	sessionId,
	onOpen,
	onBatch,
}: {
	sessionId: SessionId;
	onOpen: () => Promise<void>;
	onBatch: (data: unknown) => void;
}): () => void {
	let socket: WebSocket | null = null;
	let retry: ReturnType<typeof setTimeout> | null = null;
	let stopped = false;

	function later() {
		if (!stopped) retry = setTimeout(connect, RECONNECT_MS);
	}

	async function connect() {
		const url = await safePromise(watchAgent(sessionId));
		if (stopped) return;
		if (url.errored()) return later();
		socket = new WebSocket(url.unwrap());
		socket.addEventListener("open", () => void onOpen());
		socket.addEventListener("message", (event) => onBatch(event.data));
		socket.addEventListener("close", later);
	}

	void connect();
	return () => {
		stopped = true;
		if (retry !== null) clearTimeout(retry);
		socket?.close();
	};
}

function isDraft(message: AgentStreamMessage): message is AgentStreamDraft {
	return message.kind !== "saved";
}

/** The place of the last event the page has; 0 before the first. */
function lastSeq(events: AgentEvent[]): number {
	const last = events.at(-1);
	if (last === undefined) return 0;
	return last.seq;
}

/** What the page has, with what D1 read since: the new events after its own. */
function joined(before: AgentRead, more: AgentRead): AgentRead {
	const after = lastSeq(before.events);
	return { events: [...before.events, ...more.events.filter((event) => event.seq > after)] };
}
