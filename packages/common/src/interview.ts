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
 * is each kind's plan's to say (the screening interview's: the engine's interview/plan.ts).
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
