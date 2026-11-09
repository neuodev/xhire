import { log } from "@temporalio/workflow";
import { safe } from "@xhire/common";
import type { InterviewWithProgress } from "@xhire/db/schemas";
import type { InterviewReminderType } from "@xhire/email";

import { type Decision, decideInterview, LOOK_AGAIN_MS, type Room } from "@/interview/decide";
import {
	endExpiredInterview,
	markInterviewDormant,
	markInterviewLeft,
	readInterview,
	readInterviewRoom,
	sendInterviewReminder,
} from "@/workflows/application/activities";
import {
	type ApplicationState,
	isLiveInterview,
	type LiveInterview,
} from "@/workflows/application/state";

/**
 * The probing sub-phase, of either interview: the engine finds out where it stands, instead of trusting
 * the agent to say so (docs/interview/lifecycle/probe.md). It reads D1, then the room, and
 * `decideInterview` says what to do. A step that fails never fails the run: it stays as it was, and
 * looks again in 5 minutes.
 *
 *   D1 says completed                  → evaluating
 *   nobody there, past its time        → evaluating, or cancelling if no question began
 *   occupied                           → as it was, looking again in 5 minutes
 *   nobody there, a reminder due       → as it was, the email sent, looking again at the next one due
 *   nobody there, time left            → as it was, looking again when the next thing is due
 */

/** What carrying out one decision needs. */
type DecisionContext = {
	/** The run's state. */
	state: ApplicationState;
	/** The interview, as the run follows it. */
	interview: LiveInterview;
	/** The interview, as D1 holds it. */
	row: InterviewWithProgress;
	/** What LiveKit says of its room. */
	room: Room;
	/** The moment of this look, in ms since the epoch: the workflow's clock. */
	now: number;
};

/** Looks at the interview, however that goes: a look that fails is only tried again later. */
export async function probeInterview(state: ApplicationState): Promise<void> {
	const interview = state.interview;
	if (interview === null || !isLiveInterview(interview)) throw new Error("No interview to probe");
	state.record("interview-look-began", {});
	const looked = await safe(lookAtInterview(state, interview));
	if (!looked.errored()) return;

	/** Nothing was learned, so all that changes is when to look next. */
	log.warn("Could not look at the interview", { id: interview.id, error: looked.error() });
	state.record("interview-looked", {
		started: interview.status === "started",
		reminderCount: interview.reminderCount,
		followUpCount: interview.followUpCount,
		// The workflow's clock, which replays the same.
		lookAt: Date.now() + LOOK_AGAIN_MS,
		unknownSince: interview.unknownSince,
	});
}

/** One look: D1, then the room, then what the two say to do. */
async function lookAtInterview(state: ApplicationState, interview: LiveInterview): Promise<void> {
	// The workflow's clock, which replays the same.
	const now = Date.now();
	const row = await readInterview(interview.id);

	/** A row gone leaves nothing to look at, and nothing to pay for. */
	if (row === null) {
		state.record("interview-lapsed", {});
		return;
	}
	const room = await readRoom({ interview, row, now });
	const decision = decideInterview({
		evidence: {
			...row,
			room,
			sentReminderCount: interview.reminderCount,
			sentFollowUpCount: interview.followUpCount,
		},
		now,
	});
	await carryOut(decision, { state, interview, row, room, now });
}

/**
 * What LiveKit says of the room. Not read once D1 says it is over, so an outage never holds that up.
 * Once its retries run out, it is unknown, since it first was:
 *
 *   D1 says it is over        → empty, unread
 *   read                      → empty or occupied
 *   read fails, first time    → unknown since now
 *   read fails, again         → unknown since it first failed
 */
async function readRoom({
	interview,
	row,
	now,
}: Pick<DecisionContext, "interview" | "row" | "now">): Promise<Room> {
	if (row.endReason !== null || row.status === "dormant") return { status: "empty" };
	const room = await safe(readInterviewRoom(interview.id));
	if (room.errored()) return { status: "unknown", since: interview.unknownSince ?? now };
	return room.unwrap();
}

/** Records the interview as still going, with this look's counts, and when to look next. */
function recordLook(
	{ state, interview, row, room }: DecisionContext,
	next: {
		/** The invitation's reminders sent, with any this look sent. */
		reminderCount?: number;
		/** The follow-ups sent, with any this look sent. */
		followUpCount?: number;
		/** When to look next, in ms since the epoch. */
		lookAt: number;
	},
): void {
	state.record("interview-looked", {
		started: row.startedAt !== null,
		reminderCount: next.reminderCount ?? interview.reminderCount,
		followUpCount: next.followUpCount ?? interview.followUpCount,
		lookAt: next.lookAt,
		unknownSince: room.status === "unknown" ? room.since : null,
	});
}

/**
 * Does what the decision says. A conditional write that changes nothing means a join moved the
 * invitation, or the write already took on an earlier attempt, so the next look finds out which.
 */
async function carryOut(decision: Decision, context: DecisionContext): Promise<void> {
	const soon = context.now + LOOK_AGAIN_MS;
	const id = context.interview.id;
	if (decision.action === "already-ended") {
		context.state.record("interview-ended", { reason: decision.reason, endedAt: context.now });
		return;
	}
	if (decision.action === "already-dormant") {
		context.state.record("interview-lapsed", {});
		return;
	}
	if (decision.action === "end-interview") {
		await endInterview(decision.reason, context);
		return;
	}
	if (decision.action === "mark-dormant") {
		const dormant = await markInterviewDormant({ id, endedAt: context.now });
		if (dormant) context.state.record("interview-lapsed", {});
		else recordLook(context, { lookAt: soon });
		return;
	}
	if (decision.action === "mark-left") {
		await markInterviewLeft({ id, leftAt: context.now });
		recordLook(context, { followUpCount: 0, lookAt: decision.lookAt });
		return;
	}
	if (decision.action === "send-reminder") {
		await emailReminder("start", context);
		recordLook(context, { reminderCount: decision.sentCount, lookAt: decision.lookAt });
		return;
	}
	if (decision.action === "send-follow-up") {
		await emailReminder("resume", context);
		recordLook(context, { followUpCount: decision.sentCount, lookAt: decision.lookAt });
		return;
	}
	if (decision.action === "flag-stuck-call")
		log.error("A call is stuck, long past its time", { id });
	recordLook(context, { lookAt: decision.lookAt });
}

/**
 * Emails the candidate the reminder the look asked for. A send that fails for good, such as to a
 * candidate with no name or email, is logged and counted as sent: one email is not worth the
 * application, and the next one due tries again.
 */
async function emailReminder(type: InterviewReminderType, context: DecisionContext): Promise<void> {
	const sent = await safe(
		sendInterviewReminder({
			applicationId: context.state.applicationId,
			kind: context.row.kind,
			type,
		}),
	);
	if (sent.errored())
		log.warn("Could not remind the candidate", { id: context.interview.id, error: sent.error() });
}

/**
 * Ends the interview, the agent never having said so. Only one the candidate left waits on the write,
 * as they may be joining as it closes; the others have nothing left to join for, and the evaluating
 * phase writes their end:
 *
 *   covered, out-of-time                 → evaluating
 *   candidate-left, still past its time  → evaluating
 *   candidate-left, a join moved it      → as it was, looking again in 5 minutes
 */
async function endInterview(reason: EndReason, context: DecisionContext): Promise<void> {
	const closed = await closeLeftInterview(reason, context);
	if (closed) context.state.record("interview-ended", { reason, endedAt: context.now });
	else recordLook(context, { lookAt: context.now + LOOK_AGAIN_MS });
}

/** Why a look ended the interview. */
type EndReason = Extract<Decision, { action: "end-interview" }>["reason"];

/**
 * Writes the end of an interview the candidate left, saying whether it closed. Any other end has no
 * join to race, so it counts as closed with nothing written:
 *
 *   covered, out-of-time                 → true, nothing written
 *   candidate-left, still past its time  → true, the end written
 *   candidate-left, a join moved it      → false
 */
async function closeLeftInterview(reason: EndReason, context: DecisionContext): Promise<boolean> {
	if (reason !== "candidate-left") return true;
	return await endExpiredInterview({ id: context.interview.id, reason, endedAt: context.now });
}
