import {
	type ApplicationState,
	type AssessmentRunState,
	type InterviewRunState,
	MAX_REMINDERS,
	type TechnicalRunState,
} from "@/workflows/application/state";

/**
 * Where an application stands, the state machine's phases in order:
 * - awaiting-application: the run started before the candidate applied;
 * - screening: reading their CV, LinkedIn and GitHub;
 * - inviting: holding the screening interview's charge, as the budget allows, writing its plan
 *   and inviting the candidate;
 * - not-invited: no plan could be written, so the candidate was not invited;
 * - invited: the candidate may join the interview until the invitation runs out;
 * - ending-interview: the agent ended it; recording that, and settling the charge;
 * - expiring-interview: the invitation ran out first; recording that, and cancelling the charge;
 * - interviewed, interview-expired: the interview is over, and the next stage's events awaited;
 * - inviting-to-assessment: the assessment is assigned; inviting the candidate and emailing them;
 * - assessing: the candidate may open and submit it, reminded until they do or go dormant;
 * - reminding: a reminder is due; emailing it;
 * - marking-dormant: the last reminder went unanswered; marking the submission dormant;
 * - holding-assessment-charge: the candidate submitted; emailing their receipt, and holding the
 *   charge;
 * - archiving-assessment: archiving the repository they submitted in the bucket;
 * - evaluating-assessment: asking Clef about the submission, saving its report, and settling the
 *   charge;
 * - assessment-evaluated: the report is saved, and the next stage's events awaited;
 * - inviting-to-technical: the candidate moved on; holding the technical interview's charge,
 *   packing their repository's HEAD, writing its plan and inviting them;
 * - technical-not-invited: no plan could be written, so the candidate was not invited;
 * - technical-invited: the candidate may join the interview until the invitation runs out;
 * - ending-technical: the agent ended it; recording that, and settling the charge;
 * - expiring-technical: the invitation ran out first; recording that, and cancelling the charge;
 * - technical-interviewed, technical-expired: the interview is over.
 */
export const APPLICATION_PHASES = [
	"awaiting-application",
	"screening",
	"inviting",
	"not-invited",
	"invited",
	"ending-interview",
	"expiring-interview",
	"interviewed",
	"interview-expired",
	"inviting-to-assessment",
	"assessing",
	"reminding",
	"marking-dormant",
	"holding-assessment-charge",
	"archiving-assessment",
	"evaluating-assessment",
	"assessment-evaluated",
	"inviting-to-technical",
	"technical-not-invited",
	"technical-invited",
	"ending-technical",
	"expiring-technical",
	"technical-interviewed",
	"technical-expired",
] as const;

export type ApplicationPhase = (typeof APPLICATION_PHASES)[number];

/** The phase each of the interview's statuses puts the application in. */
const INTERVIEW_PHASES = {
	"not-invited": "not-invited",
	invited: "invited",
	ending: "ending-interview",
	expiring: "expiring-interview",
	completed: "interviewed",
	expired: "interview-expired",
} as const satisfies Record<InterviewRunState["status"], ApplicationPhase>;

/** The phase each of the technical interview's statuses puts the application in. */
const TECHNICAL_PHASES = {
	inviting: "inviting-to-technical",
	"not-invited": "technical-not-invited",
	invited: "technical-invited",
	ending: "ending-technical",
	expiring: "expiring-technical",
	completed: "technical-interviewed",
	expired: "technical-expired",
} as const satisfies Record<TechnicalRunState["status"], ApplicationPhase>;

/**
 * The phase an application is in, worked out from its state, never stored, so the two cannot
 * disagree:
 *
 *   applied  screened  interview   phase
 *   no       no        none        awaiting-application
 *   yes      no        none        screening
 *   yes      yes       none        inviting
 *   yes      yes       invited     invited (and so on, by INTERVIEW_PHASES)
 *
 * The assessment, assigned only once the interview is over, puts it in its own phases
 * (assessmentPhase), and the technical interview, moved on to only once the assessment is evaluated,
 * in its own after those (TECHNICAL_PHASES).
 */
export function phaseOf(state: ApplicationState): ApplicationPhase {
	if (!state.applied) return "awaiting-application";
	if (!state.screened) return "screening";
	if (state.technical !== null) return TECHNICAL_PHASES[state.technical.status];
	if (state.assessment !== null) return assessmentPhase(state.assessment);
	if (state.interview === null) return "inviting";
	return INTERVIEW_PHASES[state.interview.status];
}

/**
 * The phase the assessment puts the application in. An invited one is assessing until a reminder
 * is due, then reminding, or marking it dormant once MAX_REMINDERS were sent:
 *   { due: true, reminders: 2 } → reminding;  { due: true, reminders: 3 } → marking-dormant
 */
function assessmentPhase(assessment: AssessmentRunState): ApplicationPhase {
	switch (assessment.status) {
		case "inviting":
			return "inviting-to-assessment";
		case "invited":
			if (!assessment.due) return "assessing";
			if (assessment.reminders < MAX_REMINDERS) return "reminding";
			return "marking-dormant";
		case "holding":
			return "holding-assessment-charge";
		case "archiving":
			return "archiving-assessment";
		case "evaluating":
			return "evaluating-assessment";
		case "evaluated":
			return "assessment-evaluated";
	}
}

/**
 * The phases with nothing to do but wait for the next event: the run sleeps in them until a
 * signal arrives, or until the deadline the state sets (an invitation running out, a reminder).
 */
export type IdlePhase = Extract<
	ApplicationPhase,
	| "awaiting-application"
	| "not-invited"
	| "invited"
	| "interviewed"
	| "interview-expired"
	| "assessing"
	| "assessment-evaluated"
	| "technical-not-invited"
	| "technical-invited"
	| "technical-interviewed"
	| "technical-expired"
>;

/** The phases with work to run. */
export type WorkPhase = Exclude<ApplicationPhase, IdlePhase>;

const IDLE: ReadonlySet<ApplicationPhase> = new Set<IdlePhase>([
	"awaiting-application",
	"not-invited",
	"invited",
	"interviewed",
	"interview-expired",
	"assessing",
	"assessment-evaluated",
	"technical-not-invited",
	"technical-invited",
	"technical-interviewed",
	"technical-expired",
]);

/** Whether the phase waits for an event rather than does work. */
export function isIdle(phase: ApplicationPhase): phase is IdlePhase {
	return IDLE.has(phase);
}
