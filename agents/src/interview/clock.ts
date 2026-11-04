/** A minute, in ms. */
export const MINUTE_MS = 60_000;

/**
 * An interview's clock: the minutes used, those talked before this call and those since it opened,
 * and the minutes left of `minutes`. The agent reads it before every reply (`describeTime`); its tools
 * check the model's choices against it (interview/tools.ts); the candidate's call counts down from it
 * (`readMsLeft`), so the two can only differ by how the words round it.
 */
export type Clock = {
	/** The whole minutes used, rounded down: 9.5 → 9. */
	readMinutesUsed(): number;
	/** The whole minutes left, as the used ones leave them: 15 − 9 = 6. */
	readMinutesLeft(): number;
	/** The ms left, exact where the minutes are whole: 5.5 minutes → 330000 here, 6 there. */
	readMsLeft(): number;
	/** "Clock: 9 of 15 minutes used, 6 left." */
	describeTime(): string;
};

/**
 * The clock of a call opened at `openedAt`, of `minutes` in all, with `talkedMs` talked before it:
 *
 *   of 15, talked 5 minutes, opened 4.5 minutes ago   → used 9, left 6, 5.5 minutes in ms (330000)
 *   of 15, talked 5.5 minutes, opened 4.5 minutes ago → used 10, left 5, 5 minutes in ms (300000)
 *   of 15, talked nothing, opened 17 minutes ago      → used 17, left 0, 0 ms
 */
export function buildClock({
	minutes,
	talkedMs,
	openedAt,
}: {
	/** The minutes the interview has in all. */
	minutes: number;
	/** The time talked in its earlier sessions, in ms. */
	talkedMs: number;
	/** When this call opened, in ms since the epoch. */
	openedAt: number;
}): Clock {
	/** The time used so far, in ms: what was talked before, and this call's. */
	const readMsUsed = () => talkedMs + (Date.now() - openedAt);
	const readMinutesUsed = () => Math.floor(readMsUsed() / MINUTE_MS);
	const readMinutesLeft = () => Math.max(minutes - readMinutesUsed(), 0);
	return {
		readMinutesUsed,
		readMinutesLeft,
		readMsLeft: () => Math.max(minutes * MINUTE_MS - readMsUsed(), 0),
		describeTime: () =>
			`Clock: ${readMinutesUsed()} of ${minutes} minutes used, ${readMinutesLeft()} left.`,
	};
}
