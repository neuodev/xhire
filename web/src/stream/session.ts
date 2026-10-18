import { DurableObject } from "cloudflare:workers";
import { safe } from "@xhire/common";
import { type AgentStreamDraft, type AgentStreamMessage, drafted } from "@xhire/workflows";

/**
 * One agent session's live stream (@xhire/workflows, stream.ts), by the session's id: it hands
 * what the engine publishes to every page watching the session. The pages' WebSockets hibernate
 * with it, so a session no one writes to costs nothing while its pages stay open.
 */
export class Session extends DurableObject<CloudflareEnv> {
	/**
	 * The turn being written (drafted), sent to a page as it opens. Kept in memory only: lost when
	 * the object hibernates, which it can once nothing has come for some seconds, and a page
	 * opening then misses what was being written, never what D1 keeps.
	 */
	private draft: AgentStreamDraft[] = [];

	/** Lets a page in, its ticket checked (stream/index.ts): a WebSocket, sent the turn so far. */
	override async fetch(): Promise<Response> {
		const { 0: page, 1: socket } = new WebSocketPair();
		this.ctx.acceptWebSocket(socket);
		if (this.draft.length > 0) socket.send(JSON.stringify(this.draft));
		return new Response(null, { status: 101, webSocket: page });
	}

	/**
	 * Hands the messages to every page watching, as one WebSocket message. A page whose socket is
	 * closing misses them; the others still get them.
	 */
	publish(messages: AgentStreamMessage[]): void {
		this.draft = drafted(this.draft, messages);
		const data = JSON.stringify(messages);
		for (const socket of this.ctx.getWebSockets()) safe(() => socket.send(data));
	}

	/** Pages only listen: what they send is dropped. */
	override webSocketMessage(): void {}

	/** Closes our end as the page closed its own; a code a page may not send back is skipped. */
	override webSocketClose(socket: WebSocket, code: number, reason: string): void {
		safe(() => socket.close(code, reason));
	}
}
