import {
	type ApplicationIdlePhase,
	ApplicationIdlePhaseSchema,
	type ApplicationPhase,
} from "@xhire/workflows";

/**
 * Reading where an application stands (ApplicationPhaseSchema in @xhire/workflows, which lists every
 * phase and sub-phase), as worked out by `state.determinePhase()` (state.ts).
 */

/**
 * Whether the phase waits for an event rather than does work, going by the phase and its sub-phase
 * together:
 *   screening, invited   → true
 *   screening, inviting  → false
 */
export function isIdle(phase: ApplicationPhase): phase is ApplicationIdlePhase {
	return ApplicationIdlePhaseSchema.safeParse(phase).success;
}

/** Whether two phases are the same, as each is worked out afresh and never the same object. */
export function isSamePhase(one: ApplicationPhase, other: ApplicationPhase): boolean {
	return one.name === other.name && one.sub === other.sub;
}
