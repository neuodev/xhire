import type { InterviewId } from "@xhire/common";
import { models } from "@xhire/db/node";
import type { InterviewWithProgress } from "@xhire/db/schemas";

import { isRoomOccupied } from "@/clients/livekit";
import type { Room } from "@/interview/decide";

/**
 * The two reads a probe makes (docs/interview/lifecycle/probe.md), each its own activity with its own
 * retries: D1 first, and the room only when D1 does not already say the interview is over, so a
 * LiveKit outage can never hold up one that has ended. Both only read, so a retry reads again.
 */

/** The interview, with how far it got, in one query; null when there is none with this id. */
export async function readInterview(id: InterviewId): Promise<InterviewWithProgress | null> {
	return models.interviews.readWithProgress(id);
}

/**
 * What LiveKit says of the interview's room. A failure throws, and Temporal tries again, as for D1;
 * only once the attempts run out does the workflow call the room unknown.
 *
 *   a candidate on the call → { status: "occupied" }
 *   no room                 → { status: "empty" }
 */
export async function readInterviewRoom(id: InterviewId): Promise<Room> {
	const occupied = await isRoomOccupied(id);
	return occupied ? { status: "occupied" } : { status: "empty" };
}
