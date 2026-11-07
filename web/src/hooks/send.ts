"use client";

import { useAgent, useSessionContext } from "@livekit/components-react";
import { safe } from "@xhire/common";
import { ConnectionState } from "livekit-client";
import { useCallback } from "react";

import { useLatest } from "@/hooks/latest";

/**
 * Sends text to the agent on a topic, as the call's panes tell it what the candidate does (the code they
 * write, the file they read), and says whether it went. It sends nothing, and says so, unless at that very
 * moment the room is connected and an agent is in it; a send that fails is logged.
 *
 * Never otherwise, as livekit-client cannot recover from it: a send keeps its first wait for the publisher
 * connection (ensurePublisherConnected) for every send after it, and one made with no connection, before
 * the room connects or while it reconnects, fails that wait with "PC manager is closed"; it is cleared only
 * when the connection itself closes or fails, which a new one never does. One send at the wrong moment
 * would leave the agent deaf to the candidate for the rest of the call.
 *
 *   const send = useSendToAgent(CODE_TOPIC);
 *   await send(JSON.stringify(editor))
 *     connected, an agent in the room        → sent: true
 *     reconnecting, or no agent in the room  → nothing sent: false
 *     connected, an agent, the send fails    → logged: false
 */
export function useSendToAgent(topic: string): (text: string) => Promise<boolean> {
	const session = useSessionContext();
	const agent = useAgent();
	const room = useLatest(session.room);
	const listening = useLatest(agent.isConnected);
	return useCallback(
		async (text: string) => {
			/** Read when it sends, not when the page last rendered: the room may have dropped since. */
			const connected = room.current.state === ConnectionState.Connected;
			if (!connected || !listening.current) return false;
			const sent = await safe(room.current.localParticipant.sendText(text, { topic }));
			if (sent.errored()) console.error(`could not send to the agent on ${topic}`, sent.error());
			return sent.succeeded();
		},
		[topic],
	);
}
