import { clock, msOf } from "@xhire/common";
import type {
	AskedQuestion,
	Interview,
	InterviewNote,
	InterviewQuestion,
	InterviewReport,
	InterviewSection,
	InterviewSession,
	InterviewSolution,
	QuestionCode,
} from "@xhire/db/schemas";

/** What the recruiter's Screening and Technical tabs read of an interview, from what it left in D1. */

/** What Clef was asked about a screening interview as a whole, in the order the list shows them. */
export const SCREENING_QUESTIONS = [
	"experience",
	"ownership",
	"technical-depth",
	"ai-judgement",
	"collaboration",
	"problem-solving",
	"stands-behind-cv",
];

/** What an interview left of an application. */
export type CallRecord = {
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
	/** The solutions the interviewer saved, simplest first; none in a screening interview. */
	solutions: readonly InterviewSolution[];
	/** What evaluating it found; null until that is written. */
	report: InterviewReport | null;
	/** What it found in a paragraph; null until that is written. */
	summary: string | null;
};

/** What the technical interview left, and the coding question its job asks. */
export type TechnicalRecord = CallRecord & { question: AskedQuestion | null };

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

/**
 * Where a question's lines are, as an editor writes it:
 *   src/limiter.ts, 42 to 67 → "src/limiter.ts:42-67"
 *   src/limiter.ts, 14 to 14 → "src/limiter.ts:14"
 */
export function anchorOf(code: QuestionCode): string {
	if (code.from === code.to) return `${code.path}:${code.from}`;
	return `${code.path}:${code.from}-${code.to}`;
}

/**
 * A question's lines out of its file; empty for lines the file does not have:
 *   "a\nb\nc", 2 to 3 → "b\nc"
 *   "a", 5 to 6       → ""
 */
export function excerptOf(text: string, code: QuestionCode): string {
	return text
		.split("\n")
		.slice(code.from - 1, code.to)
		.join("\n");
}
