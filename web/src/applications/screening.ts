import { clock, msOf } from "@xhire/common";
import type {
	Interview,
	InterviewNote,
	InterviewQuestion,
	InterviewReport,
	InterviewSection,
	InterviewSession,
} from "@xhire/db/schemas";

/** What the recruiter's Screening tab reads of an interview, from what the stage left in D1. */

/** What Clef was asked about the interview as a whole, in the order the list shows them. */
export const SCREENING_QUESTIONS = [
	"experience",
	"ownership",
	"technical-depth",
	"ai-judgement",
	"collaboration",
	"problem-solving",
	"stands-behind-cv",
];

/** What the stage left of an application. */
export type ScreeningRecord = {
	/** The interview itself. */
	interview: Interview;
	/** Its sections in order, each with its questions in order. */
	sections: readonly InterviewSection[];
	/** The interviewer's notes, the first first. */
	notes: readonly InterviewNote[];
	/** Each call it was held over, the first first. */
	sessions: readonly InterviewSession[];
	/** The time talked from its first question on, in ms. */
	talkedMs: number;
	/** What evaluating it found; null until that is written. */
	report: InterviewReport | null;
	/** What it found in a paragraph; null until that is written. */
	summary: string | null;
};

/**
 * How far into the interview a moment falls, as a clock reads it: the time its sessions talked from
 * the first question up to it, so time away from a dropped call does not count, as for its length.
 * Null for a moment that never came:
 *
 *   started 10:03, sessions 10:00 → 10:05 and 10:20 → 10:27, moment 10:22 → 2 + 2 minutes, "4:00"
 *   a question never asked → null
 */
export function momentOf({
	at,
	call,
}: {
	/** The moment, in ms since the epoch; null for one that never came. */
	at: number | null;
	/** The interview it falls in. */
	call: {
		interview: Pick<Interview, "startedAt">;
		sessions: readonly Pick<InterviewSession, "openedAt" | "seenAt">[];
	};
}): string | null {
	const start = call.interview.startedAt;
	if (at === null || start === null) return null;

	/** The part of each session between the first question and the moment. */
	const talked = call.sessions.map((session) =>
		Math.max(Math.min(at, session.seenAt) - Math.max(session.openedAt, start), 0),
	);
	return clock(talked.reduce((sum, part) => sum + part, 0) / msOf("1s"));
}

/**
 * How many of a question's listen-for points its answer showed, once there are any to count:
 *   done, 2 of 3 shown → { shown: 2, total: 3 }
 *   skipped, or nothing to listen for → null
 */
export function pointsOf(
	question: Pick<InterviewQuestion, "status" | "heard">,
): { shown: number; total: number } | null {
	if (question.status !== "done" || question.heard === null || question.heard.length === 0)
		return null;
	return {
		shown: question.heard.filter((point) => point.shown).length,
		total: question.heard.length,
	};
}
