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
