import type { ApplicationState } from "@/workflows/application/state";

/**
 * Where an application stands, the state machine's phases in order:
 * - awaiting-application: the run started before the candidate applied;
 * - screening: reading their LinkedIn (and later their CV and GitHub);
 * - screened: screening is saved, and the next stage's events are awaited.
 */
export const APPLICATION_PHASES = ["awaiting-application", "screening", "screened"] as const;

export type ApplicationPhase = (typeof APPLICATION_PHASES)[number];

/**
 * The phase an application is in, worked out from its state, never stored, so the two cannot
 * disagree:
 *
 *   applied  screened  phase
 *   no       no        awaiting-application
 *   yes      no        screening
 *   yes      yes       screened
 */
export function phaseOf(state: ApplicationState): ApplicationPhase {
	if (!state.applied) return "awaiting-application";
	if (!state.screened) return "screening";
	return "screened";
}

/**
 * The phases with nothing to do but wait for the next event: the run sleeps in them until a
 * signal arrives.
 */
export type IdlePhase = Extract<ApplicationPhase, "awaiting-application" | "screened">;

/** The phases with work to run. */
export type WorkPhase = Exclude<ApplicationPhase, IdlePhase>;

const IDLE: ReadonlySet<ApplicationPhase> = new Set<IdlePhase>([
	"awaiting-application",
	"screened",
]);

/** Whether the phase waits for an event rather than does work. */
export function isIdle(phase: ApplicationPhase): phase is IdlePhase {
	return IDLE.has(phase);
}
