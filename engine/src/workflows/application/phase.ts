import type { ApplicationState, InterviewRunState } from "@/workflows/application/state";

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
 * - interviewed, interview-expired: the interview is over, and the next stage's events awaited.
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

/**
 * The phase an application is in, worked out from its state, never stored, so the two cannot
 * disagree:
 *
 *   applied  screened  interview   phase
 *   no       no        none        awaiting-application
 *   yes      no        none        screening
 *   yes      yes       none        inviting
 *   yes      yes       invited     invited (and so on, by INTERVIEW_PHASES)
 *   yes      no        invited     screening: rescreen, then back to invited
 */
export function phaseOf(state: ApplicationState): ApplicationPhase {
	if (!state.applied) return "awaiting-application";
	if (!state.screened) return "screening";
	if (state.interview === null) return "inviting";
	return INTERVIEW_PHASES[state.interview.status];
}

/**
 * The phases with nothing to do but wait for the next event: the run sleeps in them until a
 * signal arrives, or, invited, until the invitation runs out.
 */
export type IdlePhase = Extract<
	ApplicationPhase,
	"awaiting-application" | "not-invited" | "invited" | "interviewed" | "interview-expired"
>;

/** The phases with work to run. */
export type WorkPhase = Exclude<ApplicationPhase, IdlePhase>;

const IDLE: ReadonlySet<ApplicationPhase> = new Set<IdlePhase>([
	"awaiting-application",
	"not-invited",
	"invited",
	"interviewed",
	"interview-expired",
]);

/** Whether the phase waits for an event rather than does work. */
export function isIdle(phase: ApplicationPhase): phase is IdlePhase {
	return IDLE.has(phase);
}
