import { SCREENING_MINUTES } from "@xhire/common";

/** A minute, in ms. */
export const MINUTE_MS = 60_000;

/**
 * The interview's clock: the minutes used, those spent before this call and those since it
 * opened, and the minutes left of SCREENING_MINUTES. The agent reads it before every reply
 * (`text`); its tools check the model's choices against it (interview/tools.ts).
 */
export type Clock = {
	used(): number;
	left(): number;
	/** "Clock: 9 of 15 minutes used, 6 left." */
	text(): string;
};

/**
 * The clock of a call opened at `openedAt`, with `spent` minutes used before it:
 *
 *   spent 5, opened 4.5 minutes ago → used 9, left 6
 *   spent 0, opened 17 minutes ago  → used 17, left 0
 */
export function interviewClock(spent: number, openedAt: number): Clock {
	const used = () => spent + Math.floor((Date.now() - openedAt) / MINUTE_MS);
	const left = () => Math.max(SCREENING_MINUTES - used(), 0);
	return {
		used,
		left,
		text: () => `Clock: ${used()} of ${SCREENING_MINUTES} minutes used, ${left()} left.`,
	};
}
