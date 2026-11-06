import { ParticipantInfo_Kind } from "@livekit/protocol";
import { type InterviewId, once } from "@xhire/common";
import { EgressClient, RoomServiceClient } from "livekit-server-sdk";

import { config } from "@/config";

/**
 * LiveKit's server API, which the engine only ever reads: ending a call is the agent's alone
 * (docs/interview/lifecycle/probe.md). An interview's room is named for its id.
 */

/** The people and the agent a room counts: an Egress recording it is not a call going on. */
const CALL_KINDS: readonly ParticipantInfo_Kind[] = [
	ParticipantInfo_Kind.STANDARD,
	ParticipantInfo_Kind.AGENT,
];

/** The server API's client, made at the first read and shared by every one after it. */
const getRoomClient = once(() => {
	const livekit = config.livekit();
	return new RoomServiceClient(livekit.url, livekit.apiKey, livekit.apiSecret);
});

/** The Egress API's client, made at the first read and shared by every one after it. */
const getEgressClient = once(() => {
	const livekit = config.livekit();
	return new EgressClient(livekit.url, livekit.apiKey, livekit.apiSecret);
});

/**
 * Whether anyone is on the interview's call. A room LiveKit no longer holds is an empty one, and one
 * holding only its recording is too. Throws when LiveKit cannot be read, for the activity's retries,
 * as not knowing is not the same as nobody there:
 *
 *   no room                 → false
 *   only an Egress          → false
 *   a candidate, the agent  → true
 */
export async function isRoomOccupied(interviewId: InterviewId): Promise<boolean> {
	/** The room first, as listing the participants of one that is gone fails. */
	const rooms = await getRoomClient().listRooms([interviewId]);
	if (rooms.length === 0) return false;

	/** Who is in it, by kind. */
	const participants = await getRoomClient().listParticipants(interviewId);
	return participants.some((participant) => CALL_KINDS.includes(participant.kind));
}

/** How many of the interview's recordings have not ended: starting, running or uploading. */
export async function countActiveRecordings(interviewId: InterviewId): Promise<number> {
	const active = await getEgressClient().listEgress({ roomName: interviewId, active: true });
	return active.length;
}
