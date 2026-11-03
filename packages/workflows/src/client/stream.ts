import type { SessionId } from "@xhire/common";

import {
	AgentStreamBatchSchema,
	type AgentStreamMessage,
	agentStreamPath,
	signTicket,
} from "@/stream";

/**
 * Where the stream is: web's Worker (https://xhire.net), or locally the explorer, which runs web's
 * Worker beside `next dev` (http://localhost:8787); and the secret web shares with the engine:
 * the engine's key to publish, web's to sign tickets with.
 */
export type StreamConnection = { url: string; secret: string };

/** How long a publish may take, in milliseconds, before it is given up. */
const TIMEOUT_MS = 5_000;

/**
 * The agent's live stream (@/stream), as our servers reach it: the engine publishes to a
 * session's stream, web hands a page the address to watch it at.
 *
 *   const stream = new AgentStream({ url, secret });
 *   await stream.publish(sessionId, [{ kind: "saved", seq: 12 }]);   // the engine
 *   await stream.watchUrl(sessionId, Date.now());                      // web
 *   → "wss://xhire.net/streams/0b6f2c9e-…?ticket=0b6f2c9e-….1760800060000.9f86…"
 */
export class AgentStream {
	constructor(private readonly connection: StreamConnection) {}

	/** Hands the messages to every page watching the session; throws when the Worker refuses. */
	async publish(sessionId: SessionId, messages: AgentStreamMessage[]): Promise<void> {
		const { url, secret } = this.connection;
		const path = agentStreamPath(sessionId);
		const response = await fetch(new URL(path, url), {
			method: "POST",
			headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
			body: JSON.stringify(AgentStreamBatchSchema.parse(messages)),
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		if (!response.ok)
			throw new Error(
				`The stream refused POST ${path} (HTTP ${response.status}): ${await response.text()}`,
			);
	}

	/**
	 * The WebSocket address a page watches the session at, with a ticket good for a minute from
	 * `now`. Only for a session already checked to be the recruiter's.
	 */
	async watchUrl(sessionId: SessionId, now: number): Promise<string> {
		const { url, secret } = this.connection;
		const address = new URL(agentStreamPath(sessionId), url);
		address.protocol = address.protocol === "https:" ? "wss:" : "ws:";
		address.searchParams.set("ticket", await signTicket({ sessionId, secret, now }));
		return address.href;
	}
}
