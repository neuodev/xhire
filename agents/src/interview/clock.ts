import { SCREENING_MINUTES } from "@xhire/common";

/** A minute, in ms. */
export const MINUTE_MS = 60_000;

/**
 * The interview's clock: the minutes used, those spent before this call and those since it
 * opened, and the minutes left of SCREENING_MINUTES. The agent reads it before every reply
 * (`text`); its tools check the model's choices against it (interview/tools.ts); the candidate's
 * call counts down from it (`remaining`), so the two can only differ by how the words round it.
 */
export type Clock = {
	used(): number;
	left(): number;
	/** The ms left, exact where `left` counts whole minutes: 5.5 minutes → 330000 here, 6 there. */
	remaining(): number;
	/** "Clock: 9 of 15 minutes used, 6 left." */
	text(): string;
};

/**
 * The clock of a call opened at `openedAt`, with `spent` minutes used before it:
 *
 *   spent 5, opened 4.5 minutes ago → used 9, left 6, remaining 5.5 minutes (330000 ms)
 *   spent 0, opened 17 minutes ago  → used 17, left 0, remaining 0
 */
export function interviewClock(spent: number, openedAt: number): Clock {
	const used = () => spent + Math.floor((Date.now() - openedAt) / MINUTE_MS);
	const left = () => Math.max(SCREENING_MINUTES - used(), 0);
	return {
		used,
		left,
		remaining: () => Math.max((SCREENING_MINUTES - spent) * MINUTE_MS - (Date.now() - openedAt), 0),
		text: () => `Clock: ${used()} of ${SCREENING_MINUTES} minutes used, ${left()} left.`,
	};
}
