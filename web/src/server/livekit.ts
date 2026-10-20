import "server-only";

import { AGENT_NAME, type AgentMetadata, AgentMetadataSchema, type UserId } from "@xhire/common";
import { AccessToken, RoomAgentDispatch, RoomConfiguration } from "livekit-server-sdk";
import { z } from "zod";

/** Read on use, so a missing setting breaks only the agent, not every page. */
const LiveKitSchema = z.strictObject({
	url: z.url({ protocol: /^wss?$/ }),
	apiKey: z.string().min(1),
	apiSecret: z.string().min(1),
});

export type Connection = { serverUrl: string; participantToken: string };

/**
 * A token for a user to join a new room with our agent, dispatched with the metadata that names
 * its task. Always a new room: LiveKit dispatches the agent only when it creates the room, so
 * rejoining an open one (after a reload) would bring no agent.
 */
export async function agentConnection(
	userId: UserId,
	metadata: AgentMetadata,
): Promise<Connection> {
	const livekit = LiveKitSchema.parse({
		url: process.env.LIVEKIT_URL,
		apiKey: process.env.LIVEKIT_API_KEY,
		apiSecret: process.env.LIVEKIT_API_SECRET,
	});
	const token = new AccessToken(livekit.apiKey, livekit.apiSecret, { identity: userId, ttl: "1h" });
	const room = `${metadata.task}-${crypto.randomUUID()}`;
	token.addGrant({ room, roomJoin: true, canPublish: true, canSubscribe: true });
	token.roomConfig = new RoomConfiguration({
		agents: [
			new RoomAgentDispatch({
				agentName: AGENT_NAME,
				metadata: JSON.stringify(AgentMetadataSchema.parse(metadata)),
			}),
		],
	});
	return { serverUrl: livekit.url, participantToken: await token.toJwt() };
}
