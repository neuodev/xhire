/**
 * Where a job stands: a phase and a sub-phase within it, each one word, worked out by
 * `state.determinePhase()` (state.ts). Some sub-phases have work to run, and the rest wait for a
 * signal:
 *
 *   intake     signalling  work  starting each application's workflow, a batch at a time
 *              waiting     idle  every application is started and none waits; nothing to do until a signal
 *   selection  advancing   work  moving on the applications it selected, a batch at a time
 */

/** The phases with work to run. */
export type WorkPhase =
	| { name: "intake"; sub: "signalling" }
	| { name: "selection"; sub: "advancing" };

/** The phases with nothing to do but wait for the next signal. */
export type IdlePhase = { name: "intake"; sub: "waiting" };

export type JobPhase = WorkPhase | IdlePhase;

/** The sub-phases that wait. */
const IDLE: ReadonlySet<JobPhase["sub"]> = new Set<IdlePhase["sub"]>(["waiting"]);

/** Whether the phase waits for a signal rather than does work. */
export function isIdle(phase: JobPhase): phase is IdlePhase {
	return IDLE.has(phase.sub);
}

/** Whether two phases are the same, as each is worked out afresh and never the same object. */
export function isSamePhase(one: JobPhase, other: JobPhase): boolean {
	return one.name === other.name && one.sub === other.sub;
}
