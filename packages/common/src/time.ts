/**
 * Lengths of time, written with their unit as Temporal takes them, waiting one out, and timers
 * scheduled together and cleared together.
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

/** Milliseconds in a second. */
const MS_PER_SECOND = msOf("1s");

/**
 * A duration in seconds, as a cookie's Max-Age takes it; fractions kept for the caller to round:
 *   "10m" → 600;  "400d" → 34,560,000;  1_500 → 1.5
 */
export function secondsOf(duration: Duration): number {
	return msOf(duration) / MS_PER_SECOND;
}

/** Seconds in a minute. */
const SECONDS_PER_MINUTE = 60;

/**
 * Seconds as a clock reads them, whole minutes then the seconds left, parts of a second dropped:
 *   5 → "0:05";  872.6 → 872 → 872 / 60 = 14, 872 − 14 × 60 = 32 → "14:32";  3,725 → "62:05"
 */
export function clock(seconds: number): string {
	const whole = Math.floor(seconds);
	const minutes = Math.floor(whole / SECONDS_PER_MINUTE);
	const left = String(whole % SECONDS_PER_MINUTE).padStart(2, "0");
	return `${minutes}:${left}`;
}

/**
 * The timer every runtime this runs in has (Node, Workers, browsers). It is declared here, as
 * common assumes no runtime's globals (tsconfig.json, `types`).
 */
declare function setTimeout(callback: () => void, ms: number): unknown;

/** Cancels a timer setTimeout made, before it runs; declared here for the same reason. */
declare function clearTimeout(timer: unknown): void;

/** Resolves once `duration` has passed: sleep("2s"), sleep(500). */
export function sleep(duration: Duration): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, msOf(duration)));
}

/**
 * Timers scheduled together and cleared together, as something that ends (a call) clears all it
 * scheduled. Once cleared it stays so: a timer asked for after is never scheduled.
 *
 *   after("6m", ask), after("8m", end), clear() 3 minutes in → neither runs
 *   clear(), then after("1s", run)                           → run never runs
 */
export type Timers = {
	/** Runs `run` once `duration` has passed, unless cleared first; gives what cancels this one alone. */
	after(duration: Duration, run: () => void): () => void;
	/** Cancels every timer still to run, and every one asked for after. */
	clear(): void;
};

/** A cancel that has nothing to cancel: a timer asked for once the group was cleared. */
function cancelNothing(): void {}

/** A new, empty group of timers (Timers). */
export function buildTimers(): Timers {
	/** The timers still to run; each leaves as it runs or is cancelled. */
	const pending = new Set<unknown>();
	const state = { cleared: false };
	return {
		after(duration, run) {
			if (state.cleared) return cancelNothing;
			const timer = setTimeout(() => {
				pending.delete(timer);
				run();
			}, msOf(duration));
			pending.add(timer);
			return () => {
				clearTimeout(timer);
				pending.delete(timer);
			};
		},
		clear() {
			state.cleared = true;
			for (const timer of pending) clearTimeout(timer);
			pending.clear();
		},
	};
}
