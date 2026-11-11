/**
 * What a job's applicants list shows of where an application stands, read off the run's state: the
 * run knows more steps than a recruiter needs, so several rest under one state.
 */

import type { ApplicantStanding, ApplicantState } from "@xhire/db/schemas";

import type {
	ApplicationStageState,
	AssessmentRunState,
	InterviewRunState,
} from "@/workflows/application/state";

/** An analysis status: reading, summarizing, analyzed, … */
type AnalysisStatus = Extract<ApplicationStageState, { name: "analysis" }>["status"];

/**
 * The state each analysis status shows as: unread and summarizing are still reading for the
 * recruiter, as the job has not heard of them yet.
 */
const STATE_BY_ANALYSIS: Record<AnalysisStatus, ApplicantState> = {
	reading: "reading",
	unread: "reading",
	summarizing: "reading",
	analyzed: "analyzed",
	flagged: "flagged",
};

/**
 * The state each interview status shows as: evaluating, summarizing and rendering are over for the
 * candidate.
 */
const STATE_BY_INTERVIEW: Record<InterviewRunState["status"], ApplicantState> = {
	inviting: "inviting",
	uninvited: "uninvited",
	invited: "invited",
	started: "started",
	evaluating: "completed",
	summarizing: "completed",
	rendering: "completed",
	evaluated: "completed",
	abandoned: "completed",
	completed: "completed",
	cancelling: "expired",
	dormant: "expired",
};

/** The state each assessment status shows as, but `invited`, which readAssessmentState works out. */
const STATE_BY_ASSESSMENT: Record<
	Exclude<AssessmentRunState["status"], "invited">,
	ApplicantState
> = {
	inviting: "assigned",
	pulling: "submitted",
	submitted: "submitted",
	holding: "submitted",
	evaluating: "submitted",
	summarizing: "submitted",
	evaluated: "evaluated",
};

/**
 * The assessment's state. One invited is at the furthest step the candidate took:
 *   invited, dormant  → dormant
 *   invited, "start"  → assigned: reminded to start it
 *   invited, "submit" → opened: reminded to submit it
 *   pulling           → submitted
 */
function readAssessmentState(assessment: AssessmentRunState): ApplicantState {
	if (assessment.status !== "invited") return STATE_BY_ASSESSMENT[assessment.status];
	if (assessment.dormant) return "dormant";
	return assessment.type === "start" ? "assigned" : "opened";
}

/**
 * The state of the stage the application is at:
 *   analysis, summarizing  → reading
 *   analysis, flagged      → flagged
 *   screening, evaluating  → completed
 */
function readState(stage: ApplicationStageState): ApplicantState {
	if (stage.name === "analysis") return STATE_BY_ANALYSIS[stage.status];
	if (stage.name === "assessment") return readAssessmentState(stage.assessment);
	return STATE_BY_INTERVIEW[stage.interview.status];
}

/** Where the application stands, as its job's applicants list shows it. */
export function readStanding(stage: ApplicationStageState): ApplicantStanding {
	return { stage: stage.name, state: readState(stage) };
}
