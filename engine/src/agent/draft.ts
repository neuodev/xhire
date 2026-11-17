import type { MessageStreamEvent } from "@anthropic-ai/sdk/resources/messages";
import type { SessionId } from "@xhire/common";
import type { AgentStreamDraft } from "@xhire/workflows";

import { publish } from "@/clients/stream";

/**
 * How long Claude's pieces gather before they are published, in milliseconds: ten updates a
 * second reads as typing, at a fraction of the requests one per piece would take.
 */
export const PUBLISH_EVERY_MS = 100;

/**
 * One attempt at the model's turn, as the session's pages watch it being written: the pieces
 * Claude streams (deltas of its thinking and its reply, and the tool calls it starts), joined and
 * published every PUBLISH_EVERY_MS, in order. Its id is new on every attempt, so a page drops
 * what an attempt that failed had written.
 *
 *   const draft = new Draft(sessionId);
 *   const message = await streamClaude(request, (event) => draft.see(event));
 *   await draft.end();
 */
export class Draft {
	private readonly id = crypto.randomUUID();
	private pending: AgentStreamDraft[] = [];
	private timer: ReturnType<typeof setTimeout> | null = null;
	/** Every publish so far, one after the other, so the pages get them in order. */
	private published: Promise<void> = Promise.resolve();

	constructor(private readonly sessionId: SessionId) {}

	/** Takes one of Claude's stream events; what a page shows of it is published shortly. */
	see(event: MessageStreamEvent): void {
		const message = draftOf(this.id, event);
		if (message === null) return;
		this.pending = joined(this.pending, message);
		this.timer ??= setTimeout(() => this.flush(), PUBLISH_EVERY_MS);
	}

	/** Publishes what is left, and waits for every publish, so the turn's save comes after them. */
	async end(): Promise<void> {
		this.flush();
		await this.published;
	}

	/** Publishes what has gathered, after what was published before. */
	private flush(): void {
		if (this.timer !== null) clearTimeout(this.timer);
		this.timer = null;
		const batch = this.pending;
		this.pending = [];
		if (batch.length === 0) return;
		this.published = this.published.then(() => publish(this.sessionId, batch));
	}
}

/**
 * What a page shows of one of Claude's stream events: a piece of its thinking or its reply, or a
 * tool call starting; null for the rest (a block's end, the tool's input on its way, signatures).
 */
function draftOf(draft: string, event: MessageStreamEvent): AgentStreamDraft | null {
	if (event.type === "content_block_start" && event.content_block.type === "tool_use")
		return { kind: "tool", draft, index: event.index, tool: event.content_block.name };
	if (event.type !== "content_block_delta") return null;
	if (event.delta.type === "text_delta")
		return delta({ draft, index: event.index, block: "text", text: event.delta.text });
	if (event.delta.type === "thinking_delta")
		return delta({ draft, index: event.index, block: "thinking", text: event.delta.thinking });
	return null;
}

/** A piece of text, or null for an empty one, which shows nothing. */
function delta(
	piece: Omit<Extract<AgentStreamDraft, { kind: "delta" }>, "kind">,
): AgentStreamDraft | null {
	if (piece.text === "") return null;
	return { kind: "delta", ...piece };
}

/**
 * The pending messages with one more, a piece joined to the one before when it continues it:
 *   [delta 1 text "You have "] + delta 1 text "three" → [delta 1 text "You have three"]
 */
function joined(pending: AgentStreamDraft[], message: AgentStreamDraft): AgentStreamDraft[] {
	const last = pending.at(-1);
	if (
		last?.kind === "delta" &&
		message.kind === "delta" &&
		last.index === message.index &&
		last.block === message.block
	)
		return [...pending.slice(0, -1), { ...last, text: last.text + message.text }];
	return [...pending, message];
}
