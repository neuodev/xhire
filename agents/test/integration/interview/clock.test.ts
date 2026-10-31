import { expect, it } from "vitest";

import { interviewClock, MINUTE_MS } from "@/interview/clock";

it("counts the minutes spent before the call and those since it opened, on the real clock", () => {
	/** Opened 4.5 minutes ago with 5 spent before: whole minutes only, so 5 + 4 = 9 used, 6 left. */
	const clock = interviewClock(5, Date.now() - 4.5 * MINUTE_MS);
	expect(clock.used()).toBe(9);
	expect(clock.left()).toBe(6);
	expect(clock.text()).toBe("Clock: 9 of 15 minutes used, 6 left.");
});

it("leaves no minutes, never fewer, once the interview runs over", () => {
	/** Opened 17 minutes ago: 15 − 17 would be −2, so 0 left. */
	const clock = interviewClock(0, Date.now() - 17 * MINUTE_MS);
	expect(clock.used()).toBe(17);
	expect(clock.left()).toBe(0);
});
