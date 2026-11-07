import { z } from "zod";

/**
 * Interviews, as every workspace names them: the database (interviews), the application
 * workflow's events, web and the agent that holds the call.
 */

/**
 * The interviews a candidate is invited to: the screening interview after the analysis, and
 * later the technical one. Both are calls with our voice agent, run by a plan.
 */
export const INTERVIEW_KINDS = ["screening", "technical"] as const;

export type InterviewKind = (typeof INTERVIEW_KINDS)[number];

/**
 * Why an interview ended, as the agent says when it closes the call:
 * - covered: the plan was covered;
 * - out-of-time: the interview's time ran out;
 * - candidate-left: the candidate left and did not come back;
 * - candidate-asked: the candidate asked to stop.
 */
export const INTERVIEW_END_REASONS = [
	"covered",
	"out-of-time",
	"candidate-left",
	"candidate-asked",
] as const;

export type InterviewEndReason = (typeof INTERVIEW_END_REASONS)[number];

/**
 * An interview is held in sections, each a subset of its questions; which sections there are
 * is each kind's plan's to say (the screening interview's: the engine's interview/screening/plan.ts).
 */

/** Whether the agent always asks a question, or only while time is left. */
export const QUESTION_PRIORITIES = ["must", "if-time"] as const;

export type QuestionPriority = (typeof QUESTION_PRIORITIES)[number];

/**
 * Where a question stands during the call, as the agent marks it: pending (not reached),
 * in-progress, done, or skipped (time ran out, or the agent moved on). A section is done once
 * every question of it is done or skipped.
 */
export const QUESTION_STATUSES = ["pending", "in-progress", "done", "skipped"] as const;

export type QuestionStatus = (typeof QUESTION_STATUSES)[number];

/**
 * The languages a candidate may write their code in during the technical interview, by the id
 * web's highlighter knows each by (web/src/editor/code.ts).
 */
export const CODE_LANGUAGES = [
	"c",
	"cpp",
	"csharp",
	"go",
	"java",
	"javascript",
	"kotlin",
	"php",
	"python",
	"ruby",
	"rust",
	"sql",
	"swift",
	"typescript",
] as const;

/** One of CODE_LANGUAGES. */
export type CodeLanguage = (typeof CODE_LANGUAGES)[number];

/**
 * The solutions the interviewer asks for in the coding question, in order: the simplest one that
 * works, however slow, then a better one when there is one.
 */
export const SOLUTION_APPROACHES = ["naive", "optimized"] as const;

/** One of SOLUTION_APPROACHES. */
export type SolutionApproach = (typeof SOLUTION_APPROACHES)[number];

/**
 * Where a saved solution stands, as the interviewer judged it: working, complete and correct;
 * incomplete, unfinished or not working.
 */
export const SOLUTION_STATUSES = ["working", "incomplete"] as const;

/** One of SOLUTION_STATUSES. */
export type SolutionStatus = (typeof SOLUTION_STATUSES)[number];

/**
 * The lines of the candidate's code the interviewer highlights, counted from 1, as the tool takes
 * them:
 *
 *   { start: 7, end: 8 }
 */
export const HighlightSchema = z.strictObject({
	start: z
		.number()
		.int()
		.min(1)
		.describe("First line, as numbered in the candidate's code you were given."),
	end: z.number().int().min(1).describe("Last line. Same as start for one line."),
});

/** See HighlightSchema. */
export type Highlight = z.infer<typeof HighlightSchema>;

/**
 * Which of the candidate's editor's states a line number counts in: the version their page streamed
 * it with (EditorCodeSchema), a time in ms since the epoch, each greater than the one before, so a
 * reloaded page never repeats one:
 *
 *   sent at 1_762_500_000_000, then again in the same ms → 1_762_500_000_000, 1_762_500_000_001
 */
export const CodeVersionSchema = z.number().int().min(0);

/** See CodeVersionSchema. */
export type CodeVersion = z.infer<typeof CodeVersionSchema>;

/**
 * A highlight of the candidate's code as the agent sends it to their page, as JSON on
 * HIGHLIGHT_TOPIC: its lines, and the version of the code they count in, which the page moves them
 * from to the code on screen now.
 *
 *   lines 7 to 8 of version 1_762_500_000_000 → { start: 7, end: 8, version: 1_762_500_000_000 }
 */
export const CodeHighlightSchema = HighlightSchema.extend({ version: CodeVersionSchema });

/** See CodeHighlightSchema. */
export type CodeHighlight = z.infer<typeof CodeHighlightSchema>;

/**
 * The same highlight in the assessment review, on the same HIGHLIGHT_TOPIC, in the candidate's
 * repository: as it has many files, it also names the one the lines are in.
 *
 *   { path: "src/limiter.ts", start: 42, end: 67 }
 */
export const RepositoryHighlightSchema = HighlightSchema.extend({
	path: z.string().min(1).describe("The file the lines are in, from the repository's root."),
});

/** See RepositoryHighlightSchema. */
export type RepositoryHighlight = z.infer<typeof RepositoryHighlightSchema>;

/** Lines of a file, counted from 1, both ends included: lines 42 to 44 → { start: 42, end: 44 }. */
export const LineRangeSchema = z.strictObject({
	start: z.number().int().min(1),
	end: z.number().int().min(1),
});

/** See LineRangeSchema. */
export type LineRange = z.infer<typeof LineRangeSchema>;

/**
 * What the candidate is looking at in their repository: the file on screen, the lines in view, and
 * those they selected. References alone, never code, as it goes into the agent's context, which a
 * repository's text could otherwise escape.
 *
 *   { path: "src/limiter.ts", view: { start: 30, end: 58 }, selection: { start: 42, end: 44 } }
 */
export const RepositoryViewSchema = z.strictObject({
	path: z.string().min(1),
	view: LineRangeSchema,
	selection: LineRangeSchema.nullable(),
});

/** See RepositoryViewSchema. */
export type RepositoryView = z.infer<typeof RepositoryViewSchema>;

/**
 * How many lines a highlight is asked to keep within, so it mostly fits the editor's pane: 40 × 20 px
 * = 800 px. Guidance for the model, never enforced: a plan's question or the interviewer may show
 * more, and the editor scrolls. 30 turned plans down for a 31-line function.
 */
export const SUGGESTED_HIGHLIGHT_LINES = 40;

/** A minute, in ms: what the interviews' lengths in minutes are counted in. */
export const MINUTE_MS = 60_000;

/** The screening interview's length, in minutes: the plan is timed to it, the agent keeps to it. */
export const SCREENING_MINUTES = 15;

/**
 * The technical interview's length, in minutes: the assessment review, then the coding question,
 * which has what the review leaves: done at minute 26, it has 60 − 26 = 34.
 */
export const TECHNICAL_MINUTES = 60;

/**
 * The assessment review's length, in minutes: the technical interview's first half, the plan timed
 * to it and the agent keeping to it.
 */
export const ASSESSMENT_REVIEW_MINUTES = 30;

/** The minutes each kind of interview has, across all its sessions. */
export const INTERVIEW_MINUTES: Record<InterviewKind, number> = {
	screening: SCREENING_MINUTES,
	technical: TECHNICAL_MINUTES,
};

/**
 * The minutes past the limit the agent has to say goodbye, before its own code ends the call:
 * 15 + 2 = 17 for screening, 60 + 2 = 62 for technical.
 */
export const CLOSING_MINUTES = 2;

/**
 * Where a section stands, as the candidate's call shows it: pending (none of its questions
 * reached), in-progress, or done (every question done or skipped).
 */
export const SECTION_STATUSES = ["pending", "in-progress", "done"] as const;

export type SectionStatus = (typeof SECTION_STATUSES)[number];

/**
 * Where a section stands, from its questions':
 *
 *   [pending, pending]       → pending
 *   [done, pending]          → in-progress
 *   [in-progress, pending]   → in-progress
 *   [done, skipped]          → done
 *   []                       → done (nothing left to ask)
 */
export function sectionStatus(questions: readonly { status: QuestionStatus }[]): SectionStatus {
	const statuses = questions.map(({ status }) => status);
	if (statuses.every((status) => status === "done" || status === "skipped")) return "done";
	if (statuses.every((status) => status === "pending")) return "pending";
	return "in-progress";
}

/**
 * Whether the technical interview's assessment review is still to hold: its plan has a question
 * not done or skipped. The agent holds it then (agents/src/tasks/technical.ts), and the candidate's
 * page shows the repository for it; otherwise both go to the coding question.
 *   [[done, pending]]     → true
 *   [[done], [skipped]]   → false (the review is over)
 *   []                    → false (no plan: development's rewind invites without one)
 */
export function isReviewPending(
	sections: readonly { questions: readonly { status: QuestionStatus }[] }[],
): boolean {
	return sections.some(({ questions }) => sectionStatus(questions) !== "done");
}

/**
 * How far the interview is, as the candidate sees it: each section's name and where it stands,
 * never its questions.
 */
export const InterviewProgressSchema = z.strictObject({
	sections: z.array(
		z.strictObject({
			name: z.string().min(1),
			status: z.enum(SECTION_STATUSES),
		}),
	),
});

export type InterviewProgress = z.infer<typeof InterviewProgressSchema>;

/** The progress of sections and their questions: each section's name and `sectionStatus`. */
export function interviewProgress(
	sections: readonly { name: string; questions: readonly { status: QuestionStatus }[] }[],
): InterviewProgress {
	return {
		sections: sections.map(({ name, questions }) => ({ name, status: sectionStatus(questions) })),
	};
}

/**
 * What the interviewer tells the candidate's call, as JSON on INTERVIEW_TOPIC: the progress after
 * each question it marks, the time left by its own clock, and that the interview ended, and why,
 * just before it leaves the room, so the call closes as finished rather than dropped. The time goes
 * as what is left, in ms, never as when it ends: the two machines' clocks may disagree by minutes.
 * It also tells the technical interview's call that the assessment review ended, so the call moves
 * on to the coding question.
 *
 *   { kind: "progress", sections: [{ name: "resume-walkthrough", status: "done" }, …] }
 *   { kind: "clock", remaining: 330000 }  → 5:30 left
 *   { kind: "ended", reason: "covered" }
 *   { kind: "assessment-review-ended" }
 */
export const InterviewUpdateSchema = z.discriminatedUnion("kind", [
	InterviewProgressSchema.extend({ kind: z.literal("progress") }),
	z.strictObject({ kind: z.literal("clock"), remaining: z.number().nonnegative() }),
	z.strictObject({ kind: z.literal("ended"), reason: z.enum(INTERVIEW_END_REASONS) }),
	z.strictObject({ kind: z.literal("assessment-review-ended") }),
]);

export type InterviewUpdate = z.infer<typeof InterviewUpdateSchema>;
