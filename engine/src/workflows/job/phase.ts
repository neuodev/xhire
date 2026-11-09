/**
 * Where a job stands: a phase and a sub-phase within it, each one word, worked out by
 * `state.determinePhase()` (state.ts). Some sub-phases have work to run, and the rest wait for a
 * signal:
 *
 *   selection  deciding   work  reading D1 and deciding who is read and who goes through each gate
 *              releasing  work  signalling the applications released to start, a batch at a time
 *              advancing  work  moving on the applications it chose, a batch at a time
 *   idle       waiting    idle  the last round is carried out and no other is due; nothing to do until a
 *                               signal, or until a candidate kept for more to choose from has waited long enough
 */

/** The phases with work to run: the steps of a round. */
export type WorkPhase = { name: "selection"; sub: "deciding" | "releasing" | "advancing" };

/** The phases with nothing to do but wait for the next signal. */
export type IdlePhase = { name: "idle"; sub: "waiting" };

export type JobPhase = WorkPhase | IdlePhase;

/** The sub-phases that wait. */
const IDLE: ReadonlySet<JobPhase["sub"]> = new Set<IdlePhase["sub"]>(["waiting"]);

/** Whether the phase waits for a signal rather than does work. */
export function isIdle(phase: JobPhase): phase is IdlePhase {
	return IDLE.has(phase.sub);
}
