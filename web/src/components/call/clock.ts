/**
 * The call's countdown, run from what the agent says is left of its clock (agents/src/interview/
 * clock.ts), so the candidate and the agent never count separately. It never reads the time of day:
 * the two machines' may disagree by minutes. It counts from when the agent's word arrived, on this
 * page's own monotonic clock (`performance.now`), which is off by only the word's way here and which
 * a tab asleep in the background does not stop.
 */

/** Milliseconds in a second. */
const SECOND_MS = 1000;

/** Seconds in a minute. */
const MINUTE_SECONDS = 60;

/** The agent's latest word on the time: the ms left, and when it arrived (`performance.now`). */
export type ClockReading = { remaining: number; at: number };

/**
 * The ms left at `now`, never fewer than none:
 *
 *   330000 left at 1000, now 4000  → 327000
 *   2000 left at 1000, now 9000    → 0
 */
export function readMsLeft({ reading, now }: { reading: ClockReading; now: number }): number {
	return Math.max(reading.remaining - (now - reading.at), 0);
}

/**
 * The time left as a timer reads it, up to the whole second, so it shows 0:00 only once time is up:
 *
 *   3600000 → "60:00"
 *   900000  → "15:00"
 *   330000  → "5:30"
 *   329400  → "5:30"
 *   500     → "0:01"
 *   0       → "0:00"
 */
export function formatTimeLeft(remaining: number): string {
	const seconds = Math.ceil(remaining / SECOND_MS);
	const minutes = Math.floor(seconds / MINUTE_SECONDS);
	const rest = String(seconds % MINUTE_SECONDS).padStart(2, "0");
	return `${minutes}:${rest}`;
}

/**
 * How much of an interview of `minutes` is left, from 1 for all of it to 0 for none:
 *
 *   900000 of 15 minutes  → 1
 *   450000 of 15 minutes  → 0.5
 *   1800000 of 60 minutes → 0.5
 *   0 of 15 minutes       → 0
 */
export function computeShareLeft({
	remaining,
	minutes,
}: {
	remaining: number;
	minutes: number;
}): number {
	return Math.min(remaining / (minutes * MINUTE_SECONDS * SECOND_MS), 1);
}
