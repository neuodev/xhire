/**
 * Lengths of time, written with their unit as Temporal takes them, and waiting one out.
 */
import ms, { type StringValue } from "ms";

/**
 * A length of time, as Temporal takes one: a string the `ms` package reads, or a number of
 * milliseconds, so a setting says its unit where it is written:
 *   "500ms", "2s", "1.5 minutes", "1h"   or   2_000
 */
export type Duration = StringValue | number;

/**
 * A duration in milliseconds:
 *   "500ms" → 500;  "2s" → 2,000;  "1.5 minutes" → 90,000;  2_000 → 2,000
 */
export function msOf(duration: Duration): number {
	if (typeof duration === "number") return duration;
	return ms(duration);
}

/**
 * The timer every runtime this runs in has (Node, Workers, browsers). It is declared here, as
 * common assumes no runtime's globals (tsconfig.json, `types`).
 */
declare function setTimeout(callback: () => void, ms: number): unknown;

/** Resolves once `duration` has passed: sleep("2s"), sleep(500). */
export function sleep(duration: Duration): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, msOf(duration)));
}
