import {
	CLOSING_MINUTES,
	INTERVIEW_MINUTES,
	type InterviewEndReason,
	type InterviewKind,
} from "@xhire/common";
import type { InterviewWithProgress } from "@xhire/db/schemas";

import { MAX_REMINDERS, REMINDER_INTERVAL_MS } from "@/workflows/application/state";

/**
 * What the engine does about an interview, given what D1 and LiveKit say (docs/interview/lifecycle/
 * probe.md). A pure function, with no Temporal, LiveKit or clock in it, so each rule is a row in a
 * table test: the first row to match wins.
 *
 *   1  over in D1, whatever the room says                 → already-ended, or already-dormant
 *   2  room occupied, or a connect moments ago            → wait (or flag-stuck-call, long past its time)
 *   3  room unknown, for under 6 hours                    → wait
 *   4  started, a screening's must questions finished,
 *      room empty                                          → end-interview, covered
 *   5  started, time used up, room empty                  → end-interview, out-of-time
 *   6  started, past expiresAt, room empty                → end-interview, candidate-left
 *   7  not started, past expiresAt, room empty            → mark-dormant
 *   8  started, room empty, not yet found gone            → mark-left
 *   9  started, room empty, follow-up due                 → send-follow-up
 *  10  not started, room empty, reminder due              → send-reminder
 *  11  otherwise                                          → wait
 */

/** A minute, in ms. */
const MINUTE_MS = 60_000;

/** An hour, in ms: 60 × 60,000. */
const HOUR_MS = 60 * MINUTE_MS;

/** A day, in ms: 24 × 3,600,000. */
const DAY_MS = 24 * HOUR_MS;

/** The minutes past the closing the first look waits, so it finds the agent's own end first. */
const FIRST_LOOK_MINUTES = 3;

/** The minutes past the closing a room may stay occupied before a person is asked to look. */
const STUCK_MINUTES = 5;

/**
 * Whether an interview is over once its must questions are finished, so a look ends it covered once
 * the candidate is gone: the screening interview is its plan's questions alone; the technical
 * interview holds its coding question after its review's questions, with none of its own, so only
 * the agent's end-interview, its time running out, or its invitation's does.
 *   screening, every must question done → covered;  technical, the review done → not yet
 */
const COVERED_BY_QUESTIONS: Record<InterviewKind, boolean> = { screening: true, technical: false };

/** How long until the next look while a call may be going on, or after a step failed, in ms: 5 minutes. */
export const LOOK_AGAIN_MS = 5 * MINUTE_MS;

/**
 * How long a connect counts as a call going on, in ms: 2 minutes. Web hints the engine as it hands out
 * the token, so the first look finds the room empty until the candidate gets there, and must not take
 * them for gone.
 */
const JOIN_GRACE_MS = 2 * MINUTE_MS;

/**
 * How long a room may stay unknown before it is assumed empty, in ms: 6 hours. LiveKit is the call, so
 * with it out for that long no call is going on, and a closing cannot wait for ever.
 */
export const UNKNOWN_LIMIT_MS = 6 * HOUR_MS;

/** When each follow-up goes, after the candidate was found gone, in ms: at +1 hour and +2 days. */
const FOLLOW_UP_DELAYS_MS = [HOUR_MS, 2 * DAY_MS] as const;

/** What LiveKit says of the room: nobody there, someone there, or no answer since `since`. */
export type Room =
	| { status: "empty" }
	| { status: "occupied" }
	| {
			status: "unknown";
			/** When it first could not be read, in ms since the epoch. */
			since: number;
	  };

/** The interview, what LiveKit says of its room, and what the run has already sent. */
export type Evidence = InterviewWithProgress & {
	/** What LiveKit says of the room. */
	room: Room;
	/** The invitation's reminders sent so far. */
	sentReminderCount: number;
	/** The follow-ups sent since they were last found gone. */
	sentFollowUpCount: number;
};

/**
 * What to do about the interview. `lookAt` is when to look again, in ms since the epoch; an action
 * without one is the last. `sentCount` is how many have gone once this one has, from the clock, so an engine
 * asleep through two sends one: two due, one sent → one email, `sentCount: 2`.
 */
export type Decision =
	| { action: "already-ended"; reason: InterviewEndReason }
	| { action: "already-dormant" }
	| { action: "end-interview"; reason: InterviewEndReason }
	| { action: "mark-dormant" }
	/** Also starts the follow-ups' count again from none. */
	| { action: "mark-left"; lookAt: number }
	| { action: "send-reminder"; sentCount: number; lookAt: number }
	| { action: "send-follow-up"; sentCount: number; lookAt: number }
	/** Only logs an error for a person: the engine never touches a call. */
	| { action: "flag-stuck-call"; lookAt: number }
	| { action: "wait"; lookAt: number };

/** What a probe found about the interview, and when. */
type ProbeResult = {
	/** What it found. */
	evidence: Evidence;
	/** When it looked, in ms since the epoch. */
	now: number;
};

/**
 * The latest moment the candidate connected; null before their first.
 *
 *   joined 10:00, never again       → 10:00
 *   joined 10:00, rejoined 11:00    → 11:00
 *   never joined                    → null
 */
function readLatestJoin(evidence: Evidence): number | null {
	return evidence.rejoinedAt ?? evidence.joinedAt;
}

/**
 * Whether the room still stands as a call going on: occupied, or connected to moments ago.
 *
 *   occupied                          → true
 *   empty, connected 1 minute ago     → true
 *   empty, connected 3 minutes ago    → false
 */
function isCallGoing({ evidence, now }: ProbeResult): boolean {
	if (evidence.room.status === "occupied") return true;
	const joined = readLatestJoin(evidence);
	return joined !== null && now - joined < JOIN_GRACE_MS;
}

/**
 * Whether a room still occupied is long past its time, by the longer of the time talked and the time
 * since the last connect, as a dead agent stops counting the first. The limit is minutes + closing +
 * stuck:
 *
 *   screening, talked 23 minutes                     → 23 ≥ 15 + 2 + 5 → true
 *   screening, talked 4, connected 30 minutes ago    → 30 ≥ 22         → true
 *   technical, talked 23, connected 10 minutes ago   → 23 < 60 + 2 + 5 → false
 *   empty, just connected after 23 minutes talked    → false: nobody is there to be stuck
 */
function isStuck({ evidence, now }: ProbeResult): boolean {
	if (evidence.room.status !== "occupied") return false;
	const limit = (INTERVIEW_MINUTES[evidence.kind] + CLOSING_MINUTES + STUCK_MINUTES) * MINUTE_MS;
	const joined = readLatestJoin(evidence);
	const since = joined === null ? 0 : now - joined;
	return Math.max(evidence.talkedMs, since) >= limit;
}

/**
 * Whether the room is still unknown, for too short a time to assume it empty.
 *
 *   unknown for 5 hours  → true
 *   unknown for 6 hours  → false: assumed empty
 *   empty                → false
 */
function isStillUnknown({ evidence, now }: ProbeResult): boolean {
	const room = evidence.room;
	return room.status === "unknown" && now - room.since < UNKNOWN_LIMIT_MS;
}

/**
 * How many reminders should have gone by now, from the clock, whatever was sent, as a reminder goes
 * every REMINDER_INTERVAL_MS from `since`, at most MAX_REMINDERS:
 *
 *   5 days in   → min(3, floor(5 / 2)) = 2
 *   20 days in  → min(3, floor(20 / 2)) = 3
 */
export function countRemindersDue({
	since,
	now,
}: {
	/** When the count starts, in ms since the epoch. */
	since: number;
	/** The moment asked about, in ms since the epoch. */
	now: number;
}): number {
	return Math.min(MAX_REMINDERS, Math.floor((now - since) / REMINDER_INTERVAL_MS));
}

/**
 * How many follow-ups should have gone by now, from the clock:
 *
 *   gone 30 minutes → 0
 *   gone 2 hours    → 1
 *   gone 3 days     → 2
 */
export function countFollowUpsDue({
	leftAt,
	now,
}: {
	/** When they were found gone, in ms since the epoch. */
	leftAt: number;
	/** The moment asked about, in ms since the epoch. */
	now: number;
}): number {
	return FOLLOW_UP_DELAYS_MS.filter((delay) => leftAt + delay <= now).length;
}

/**
 * When the next look is due, the earliest of whichever apply, all still ahead of `now`: the invitation
 * running out; the next reminder, before they start; the next follow-up, once gone; and the first look
 * after a connect, so a call is always looked at, even if every hint is lost. A connect's first look is
 * minutes + closing + 3:
 *
 *   screening, invited at 0, one reminder sent, now day 2.5, ends day 7       → day 4
 *   screening, gone at 10:00, no follow-up sent, now 10:00, ends in 3 days    → 11:00
 *   screening, joined at 10:00, now 10:05, ends in 3 days                     → 10:20
 */
function readNextLook({
	evidence,
	now,
	sentReminderCount,
	sentFollowUpCount,
	leftAt,
}: {
	/** What the probe found. */
	evidence: Evidence;
	/** The moment of this look. */
	now: number;
	/** The reminders sent, with any this look sends. */
	sentReminderCount: number;
	/** The follow-ups sent, with any this look sends. */
	sentFollowUpCount: number;
	/** When they were found gone, with this look's; null while they are not. */
	leftAt: number | null;
}): number {
	const candidates = [evidence.expiresAt];

	/** The next reminder, while they have not started and any is left to send. */
	if (evidence.startedAt === null && sentReminderCount < MAX_REMINDERS)
		candidates.push(evidence.invitedAt + (sentReminderCount + 1) * REMINDER_INTERVAL_MS);

	/** The next follow-up, once started and gone, while any is left to send. */
	const delay = FOLLOW_UP_DELAYS_MS.at(sentFollowUpCount);
	if (evidence.startedAt !== null && leftAt !== null && delay !== undefined)
		candidates.push(leftAt + delay);

	/** The first look after the latest connect. */
	const joined = readLatestJoin(evidence);
	const minutes = INTERVIEW_MINUTES[evidence.kind] + CLOSING_MINUTES + FIRST_LOOK_MINUTES;
	if (joined !== null) candidates.push(joined + minutes * MINUTE_MS);

	return Math.min(...candidates.filter((candidate) => candidate > now));
}

/**
 * What to do about the interview at `now`, in ms since the epoch: the table at the top of this file,
 * first match wins, and an empty room from row 4 on is one found empty, or unknown for 6 hours. The
 * rows are kept as the table has them, so the order of the `if`s is the order of its rules.
 */
export function decideInterview({ evidence, now }: ProbeResult): Decision {
	/** Row 1: it is over in D1, so the room no longer matters. */
	if (evidence.endReason !== null) return { action: "already-ended", reason: evidence.endReason };
	if (evidence.status === "dormant") return { action: "already-dormant" };

	/** Row 2: never remind or close a live call. */
	const soon = now + LOOK_AGAIN_MS;
	if (isStuck({ evidence, now })) return { action: "flag-stuck-call", lookAt: soon };
	if (isCallGoing({ evidence, now })) return { action: "wait", lookAt: soon };

	/** Row 3: not knowing is not the same as gone. */
	if (isStillUnknown({ evidence, now })) return { action: "wait", lookAt: soon };

	const started = evidence.startedAt !== null;

	/** Rows 4 to 6: started, with nobody in the room, and over by one of three measures. */
	const covered = COVERED_BY_QUESTIONS[evidence.kind] && evidence.mustLeft === 0;
	if (started && covered) return { action: "end-interview", reason: "covered" };
	if (started && evidence.talkedMs >= INTERVIEW_MINUTES[evidence.kind] * MINUTE_MS)
		return { action: "end-interview", reason: "out-of-time" };
	if (started && now >= evidence.expiresAt)
		return { action: "end-interview", reason: "candidate-left" };

	/** Row 7: never reached a question, and the invitation has run out. */
	if (now >= evidence.expiresAt) return { action: "mark-dormant" };

	/** Row 8: found gone for the first time since they last connected, which starts the follow-ups. */
	if (started && evidence.leftAt === null) {
		const lookAt = readNextLook({
			evidence,
			now,
			sentReminderCount: evidence.sentReminderCount,
			sentFollowUpCount: 0,
			leftAt: now,
		});
		return { action: "mark-left", lookAt };
	}

	/** Row 9: a follow-up is due, keeping the count the clock gives. */
	const followUpsDueCount =
		evidence.leftAt === null ? 0 : countFollowUpsDue({ leftAt: evidence.leftAt, now });
	if (started && followUpsDueCount > evidence.sentFollowUpCount) {
		const lookAt = readNextLook({
			evidence,
			now,
			sentReminderCount: evidence.sentReminderCount,
			sentFollowUpCount: followUpsDueCount,
			leftAt: evidence.leftAt,
		});
		return { action: "send-follow-up", sentCount: followUpsDueCount, lookAt };
	}

	/** Row 10: a reminder is due, keeping the count the clock gives. */
	const remindersDueCount = countRemindersDue({ since: evidence.invitedAt, now });
	if (!started && remindersDueCount > evidence.sentReminderCount) {
		const lookAt = readNextLook({
			evidence,
			now,
			sentReminderCount: remindersDueCount,
			sentFollowUpCount: evidence.sentFollowUpCount,
			leftAt: evidence.leftAt,
		});
		return { action: "send-reminder", sentCount: remindersDueCount, lookAt };
	}

	/** Row 11: nothing is due yet. */
	const lookAt = readNextLook({
		evidence,
		now,
		sentReminderCount: evidence.sentReminderCount,
		sentFollowUpCount: evidence.sentFollowUpCount,
		leftAt: evidence.leftAt,
	});
	return { action: "wait", lookAt };
}
