import "server-only";

import { AGENT_NAME, type AgentMetadata, AgentMetadataSchema, type UserId } from "@xhire/common";
import { AccessToken, RoomAgentDispatch, RoomConfiguration } from "livekit-server-sdk";

import { config } from "@/config";

/** Where a user joins a call, and the token they join it with. */
export type Connection = { serverUrl: string; participantToken: string };

/**
 * How long a room stays open once the last participant leaves, in seconds: LiveKit dispatches
 * the agent only when it creates the room, so a room still open when the candidate joins again
 * would bring no agent. Closing it a second after they leave (and the agent with them) makes
 * every join after that create it afresh, with its agent.
 */
const ROOM_DEPARTURE_SECONDS = 1;

/**
 * A token for a user to join the interview's room with our agent, dispatched with the metadata
 * that names its task. The room is the interview's id, the same each time the candidate joins:
 *   screening interview 7c1e… → room 7c1e…
 */
export async function agentConnection(
	userId: UserId,
	metadata: AgentMetadata,
): Promise<Connection> {
	const livekit = config.livekit();
	const token = new AccessToken(livekit.apiKey, livekit.apiSecret, { identity: userId, ttl: "1h" });
	const room = metadata.interviewId;
	token.addGrant({ room, roomJoin: true, canPublish: true, canSubscribe: true });
	token.roomConfig = new RoomConfiguration({
		departureTimeout: ROOM_DEPARTURE_SECONDS,
		agents: [
			new RoomAgentDispatch({
				agentName: AGENT_NAME,
				metadata: JSON.stringify(AgentMetadataSchema.parse(metadata)),
			}),
		],
	});
	return { serverUrl: livekit.url, participantToken: await token.toJwt() };
}
