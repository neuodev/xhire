import { SCREENING_MINUTES } from "@xhire/common";
import { expect, it } from "vitest";

import { buildClock, MINUTE_MS } from "@/interview/clock";

/** A screening interview's clock, with `spent` minutes used before it opened at `openedAt`. */
function buildScreeningClock(spent: number, openedAt: number) {
	return buildClock({ minutes: SCREENING_MINUTES, spent, openedAt });
}

it("counts the minutes spent before the call and those since it opened, on the real clock", () => {
	/** Opened 4.5 minutes ago with 5 spent before: whole minutes only, so 5 + 4 = 9 used, 6 left. */
	const clock = buildScreeningClock(5, Date.now() - 4.5 * MINUTE_MS);
	expect(clock.readMinutesUsed()).toBe(9);
	expect(clock.readMinutesLeft()).toBe(6);
	expect(clock.describeTime()).toBe("Clock: 9 of 15 minutes used, 6 left.");
});

it("leaves no minutes, never fewer, once the interview runs over", () => {
	/** Opened 17 minutes ago: 15 − 17 would be −2, so 0 left. */
	const clock = buildScreeningClock(0, Date.now() - 17 * MINUTE_MS);
	expect(clock.readMinutesUsed()).toBe(17);
	expect(clock.readMinutesLeft()).toBe(0);
});
