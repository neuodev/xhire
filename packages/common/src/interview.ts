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

/** The screening interview's length, in minutes: the plan is timed to it, the agent keeps to it. */
export const SCREENING_MINUTES = 15;

/**
 * A question of the call, as the agent asks it: with how to dig into its answer, what a strong
 * answer shows (for judging the call later; never said aloud), its minutes and priority.
 */
export const CallQuestionSchema = z.strictObject({
	question: z.string().min(1),
	followUps: z.array(z.string()),
	listenFor: z.array(z.string()),
	minutes: z.number().int().positive(),
	priority: z.enum(QUESTION_PRIORITIES),
});

export type CallQuestion = z.infer<typeof CallQuestionSchema>;

/** A section of the call: its name, and its questions in order. */
export const CallSectionSchema = z.strictObject({
	name: z.string().min(1),
	questions: z.array(CallQuestionSchema),
});

export type CallSection = z.infer<typeof CallSectionSchema>;

/**
 * What the interviewer knows before the call, in two or three sentences each: what the job needs,
 * and who the candidate is. Context for the agent's follow-ups; never read out.
 */
export const CallBriefSchema = z.strictObject({
	job: z.string(),
	candidate: z.string(),
});

export type CallBrief = z.infer<typeof CallBriefSchema>;

/**
 * An interview's plan as the bucket keeps it (the interviews table's `plan` key): what the agent
 * holds the call by, its brief and sections, and how the plan was made. Web reads it for the
 * agent; `plan`, the model's whole answer, is the engine's to read (its interview/plan.ts), so
 * here it is left unread.
 */
export const CallPlanSchema = z.strictObject({
	version: z.number().int().positive(),
	model: z.string(),
	/** The key of the text the model read: prompts/<application id>/interviews/<id>/plan.txt. */
	prompt: z.string(),
	/** When it was written, in ms since the epoch: the workflow's clock. */
	createdAt: z.number().int(),
	brief: CallBriefSchema,
	sections: z.array(CallSectionSchema),
	plan: z.unknown(),
});

export type CallPlan = z.infer<typeof CallPlanSchema>;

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
 * How far the interview is, as the candidate sees it: each section's name and where it stands,
 * never its questions. The agent sends it on PROGRESS_TOPIC after each question it marks, and
 * the candidate's call shows it.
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
