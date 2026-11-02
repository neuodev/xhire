/** A minute, in ms. */
export const MINUTE_MS = 60_000;

/**
 * An interview's clock: the minutes used, those spent before this call and those since it opened,
 * and the minutes left of `minutes`. The agent reads it before every reply (`describeTime`); its tools
 * check the model's choices against it (interview/tools.ts); the candidate's call counts down from it
 * (`readMsLeft`), so the two can only differ by how the words round it.
 */
export type Clock = {
	readMinutesUsed(): number;
	readMinutesLeft(): number;
	/** The ms left, exact where the minutes are whole: 5.5 minutes → 330000 here, 6 there. */
	readMsLeft(): number;
	/** "Clock: 9 of 15 minutes used, 6 left." */
	describeTime(): string;
};

/**
 * The clock of a call opened at `openedAt`, of `minutes` in all, with `spent` minutes used before it:
 *
 *   of 15, spent 5, opened 4.5 minutes ago → used 9, left 6, 5.5 minutes in ms (330000)
 *   of 15, spent 0, opened 17 minutes ago  → used 17, left 0, 0 ms
 */
export function buildClock({
	minutes,
	spent,
	openedAt,
}: {
	minutes: number;
	spent: number;
	openedAt: number;
}): Clock {
	const readMinutesUsed = () => spent + Math.floor((Date.now() - openedAt) / MINUTE_MS);
	const readMinutesLeft = () => Math.max(minutes - readMinutesUsed(), 0);
	return {
		readMinutesUsed,
		readMinutesLeft,
		readMsLeft: () => Math.max((minutes - spent) * MINUTE_MS - (Date.now() - openedAt), 0),
		describeTime: () =>
			`Clock: ${readMinutesUsed()} of ${minutes} minutes used, ${readMinutesLeft()} left.`,
	};
}
