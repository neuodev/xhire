import type { InterviewEndReason, InterviewId } from "@xhire/common";
import { models } from "@xhire/db/node";
import type { InterviewWithProgress } from "@xhire/db/schemas";

import { isRoomOccupied } from "@/clients/livekit";
import type { Room } from "@/interview/decide";

/**
 * What a probe does (docs/interview/lifecycle/probe.md), each its own activity with its own retries.
 * Two reads: D1 first, and the room only when D1 does not already say the interview is over, so a
 * LiveKit outage can never hold up one that has ended. Then the conditional writes that settle a race
 * with a candidate joining, each safe to retry: a write retried after it took says it changed nothing,
 * and the next look finds out why.
 */

/** The interview, with how far it got, in one query; null when there is none with this id. */
export async function readInterview(id: InterviewId): Promise<InterviewWithProgress | null> {
	return models.interviews.readWithProgress(id);
}

/** Closes one the candidate left, unless a join has moved its expiry; whether it closed. */
export async function endExpiredInterview(ended: {
	/** The interview. */
	id: InterviewId;
	/** Why it ended. */
	reason: InterviewEndReason;
	/** When, in ms since the epoch: the workflow's clock. */
	endedAt: number;
}): Promise<boolean> {
	return models.interviews.endIfExpired(ended);
}

/** Closes one never started, unless a join has moved its expiry; whether it went dormant. */
export async function markInterviewDormant(dormant: {
	/** The interview. */
	id: InterviewId;
	/** When, in ms since the epoch: the workflow's clock. */
	endedAt: number;
}): Promise<boolean> {
	return models.interviews.markDormant(dormant);
}

/** Records that the candidate was found gone, unless they connected since. */
export async function markInterviewLeft(left: {
	/** The interview. */
	id: InterviewId;
	/** When they were found gone, in ms since the epoch: the workflow's clock. */
	leftAt: number;
}): Promise<void> {
	await models.interviews.markLeft(left);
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
