import "server-only";

import {
	AGENT_NAME,
	type AgentMetadata,
	AgentMetadataSchema,
	type InterviewId,
	type LiveKitRoomId,
	LiveKitRoomIdSchema,
	type UserId,
} from "@xhire/common";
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
 * The LiveKit room an interview's call is held in: the interview's id, the same each time the
 * candidate joins, so their voice agent is assigned to it before the join (server/voice.ts):
 *   screening interview 7c1e… → room 7c1e…
 */
export function readCallRoom(interviewId: InterviewId): LiveKitRoomId {
	return LiveKitRoomIdSchema.parse(interviewId);
}

/**
 * The LiveKit room a call's metadata names: the interview's (readCallRoom), or the playground
 * call's own id, which is its room too:
 *   { task: "screening-interview", interviewId: "7c1e…" } → room 7c1e…
 *   { task: "playground-call", callId: "5d1c…" }          → room 5d1c…
 */
export function readMetadataRoom(metadata: AgentMetadata): LiveKitRoomId {
	if (metadata.task === "playground-call") return LiveKitRoomIdSchema.parse(metadata.callId);
	return readCallRoom(metadata.interviewId);
}

/**
 * A token for a user to join the call's room (readMetadataRoom) with our agent, dispatched with the
 * metadata that names its task and the voice agent container it is seated on.
 */
export async function agentConnection(
	userId: UserId,
	metadata: AgentMetadata,
): Promise<Connection> {
	const livekit = config.livekit();
	const token = new AccessToken(livekit.apiKey, livekit.apiSecret, { identity: userId, ttl: "1h" });
	const room = readMetadataRoom(metadata);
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
