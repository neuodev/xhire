import { SCREENING_MINUTES } from "@xhire/common";
import { expect, it } from "vitest";

import { buildClock, buildStopwatch, MINUTE_MS } from "@/interview/clock";

/** A screening interview's clock, `talkedMinutes` talked before, running from `startedAt` or still. */
function buildScreeningClock(talkedMinutes: number, startedAt: number | null) {
	const stopwatch = buildStopwatch({ talkedMs: talkedMinutes * MINUTE_MS, startedAt });
	return buildClock({ minutes: SCREENING_MINUTES, stopwatch });
}

it("counts the time talked before the call and the time since it started, on the real clock", () => {
	/** Started 4.5 minutes ago with 5 talked before: 9.5 → 9 used, 6 left. */
	const clock = buildScreeningClock(5, Date.now() - 4.5 * MINUTE_MS);
	expect(clock.readMinutesUsed()).toBe(9);
	expect(clock.readMinutesLeft()).toBe(6);
	expect(clock.describeTime()).toBe("Clock: 9 of 15 minutes used, 6 left.");
});

it("leaves no minutes, never fewer, once the interview runs over", () => {
	/** Started 17 minutes ago: 15 − 17 would be −2, so 0 left. */
	const clock = buildScreeningClock(0, Date.now() - 17 * MINUTE_MS);
	expect(clock.readMinutesUsed()).toBe(17);
	expect(clock.readMinutesLeft()).toBe(0);
});

it("stays still until the first question, then runs from it", async () => {
	const clock = buildScreeningClock(0, null);
	expect(clock.readMsLeft()).toBe(15 * MINUTE_MS);
	clock.stopwatch.start(Date.now() - 2 * MINUTE_MS);
	await clock.stopwatch.started;
	expect(clock.readMinutesUsed()).toBe(2);
});
