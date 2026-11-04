import { log, voice } from "@livekit/agents";
import { type InterviewId, safeAsync } from "@xhire/common";
import type { SessionCloseReason } from "@xhire/db/schemas";

import { models } from "@/database";

/**
 * One instance of the interview's room, kept in D1 for as long as its call lasts: what the time talked
 * is counted from (seenAt − openedAt), what puts the call's transcripts in order, and why it ended. A
 * write that fails is logged and the call goes on, as the interview matters more than its record, and
 * the next write makes it up: only the last heartbeat's time can be lost.
 */

/** How often a call says it is still going, in ms: a crash loses at most this much of its time. */
const HEARTBEAT_MS = 30_000;

/** Each of LiveKit's reasons in our spelling; one it adds fails the typecheck until it is here. */
const CLOSE_REASONS: Record<voice.CloseReason, SessionCloseReason> = {
	[voice.CloseReason.ERROR]: "error",
	[voice.CloseReason.JOB_SHUTDOWN]: "job-shutdown",
	[voice.CloseReason.PARTICIPANT_DISCONNECTED]: "participant-disconnected",
	[voice.CloseReason.USER_INITIATED]: "user-initiated",
};

/**
 * Why the session closed, in our spelling. LiveKit types a shutdown's reason as any string, as a job
 * may pass its own, which we keep as an error, rather than leaving it null, which means the process died:
 *
 *   participant_disconnected → participant-disconnected
 *   something of the job's   → error
 */
function readCloseReason(reason: string): SessionCloseReason {
	const known = Object.entries(CLOSE_REASONS).find(([livekit]) => livekit === reason);
	if (known === undefined) return "error";
	const [, ours] = known;
	return ours;
}

/**
 * Keeps the call's session in D1: at its start, at every heartbeat, and as it closes. `onClose` gives
 * what the job must wait for before it ends, so its last write is not cut off.
 *
 *   opened at 10:00, closed at 10:06 as the candidate left
 *   → { openedAt: 10:00, seenAt: 10:06, closeReason: "participant-disconnected" }
 */
export function trackSession({
	session,
	interviewId,
	roomSid,
	onClose,
}: {
	/** The call's session. */
	session: voice.AgentSession;
	/** The interview it is a call of. */
	interviewId: InterviewId;
	/** This instance of the interview's room. */
	roomSid: string;
	/** Told what to wait for once the session closes. */
	onClose: (closing: Promise<void>) => void;
}): void {
	const openedAt = Date.now();

	/** One write of the session, which never fails the call. */
	const writeSession = async (closeReason: SessionCloseReason | null) => {
		const saved = await safeAsync(() =>
			models.interviews.saveSession({
				roomSid,
				interviewId,
				openedAt,
				seenAt: Date.now(),
				closeReason,
			}),
		);
		if (saved.errored()) log().warn({ error: saved.error() }, "could not keep the call's session");
	};

	/** The heartbeat, from the first write to the close. */
	const heartbeat = setInterval(() => writeSession(null), HEARTBEAT_MS);
	writeSession(null);

	/** The close stops the heartbeat, then writes why. */
	session.on(voice.AgentSessionEventTypes.Close, ({ reason }) => {
		clearInterval(heartbeat);
		onClose(writeSession(readCloseReason(reason)));
	});
}
