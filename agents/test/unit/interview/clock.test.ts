import { SCREENING_MINUTES } from "@xhire/common";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { interviewClock, MINUTE_MS } from "@/interview/clock";

/** When the call opened, in ms since the epoch: 2026-10-31 12:00 UTC. */
const OPENED = Date.UTC(2026, 9, 31, 12);

beforeEach(() => {
	vi.useFakeTimers({ now: OPENED });
});

afterEach(() => {
	vi.useRealTimers();
});

it("counts the minutes spent before the call and those since it opened", () => {
	const clock = interviewClock(5, OPENED);
	/** 4.5 minutes in: whole minutes only, so 5 + 4 = 9 used, 15 − 9 = 6 left. */
	vi.setSystemTime(OPENED + 4.5 * MINUTE_MS);
	expect(SCREENING_MINUTES).toBe(15);
	expect(clock.used()).toBe(9);
	expect(clock.left()).toBe(6);
	expect(clock.text()).toBe("Clock: 9 of 15 minutes used, 6 left.");
});

it("leaves no minutes, never fewer, once the interview runs over", () => {
	const clock = interviewClock(0, OPENED);
	/** 17 minutes in, past the 15: 15 − 17 would be −2, so 0 left. */
	vi.setSystemTime(OPENED + 17 * MINUTE_MS);
	expect(clock.used()).toBe(17);
	expect(clock.left()).toBe(0);
});

it("gives the time left exactly, which the whole minutes the agent reads round up", () => {
	const clock = interviewClock(5, OPENED);
	/** 4.5 minutes in: (15 − 5) − 4.5 = 5.5 minutes, as the agent's "6 left". */
	vi.setSystemTime(OPENED + 4.5 * MINUTE_MS);
	expect(clock.remaining()).toBe(5.5 * MINUTE_MS);
	expect(clock.left()).toBe(6);
});

it("leaves no time, never less, once the interview runs over", () => {
	const clock = interviewClock(0, OPENED);
	vi.setSystemTime(OPENED + 17 * MINUTE_MS);
	expect(clock.remaining()).toBe(0);
});

it("reads the time anew on every call", () => {
	const clock = interviewClock(0, OPENED);
	expect(clock.used()).toBe(0);
	vi.setSystemTime(OPENED + 2 * MINUTE_MS);
	expect(clock.used()).toBe(2);
});
