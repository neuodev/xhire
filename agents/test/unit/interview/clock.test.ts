import { SCREENING_MINUTES } from "@xhire/common";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { buildClock, MINUTE_MS } from "@/interview/clock";

/** When the call opened, in ms since the epoch: 2026-10-31 12:00 UTC. */
const OPENED = Date.UTC(2026, 9, 31, 12);

/** A screening interview's clock, with `talkedMinutes` talked before it opened at `openedAt`. */
function buildScreeningClock(talkedMinutes: number, openedAt: number) {
	return buildClock({
		minutes: SCREENING_MINUTES,
		talkedMs: talkedMinutes * MINUTE_MS,
		openedAt,
	});
}

beforeEach(() => {
	vi.useFakeTimers({ now: OPENED });
});

afterEach(() => {
	vi.useRealTimers();
});

it("counts the time talked before the call and the time since it opened", () => {
	const clock = buildScreeningClock(5, OPENED);
	/** 4.5 minutes in: whole minutes only, so 5 + 4.5 = 9.5 → 9 used, 15 − 9 = 6 left. */
	vi.setSystemTime(OPENED + 4.5 * MINUTE_MS);
	expect(SCREENING_MINUTES).toBe(15);
	expect(clock.readMinutesUsed()).toBe(9);
	expect(clock.readMinutesLeft()).toBe(6);
	expect(clock.describeTime()).toBe("Clock: 9 of 15 minutes used, 6 left.");
});

it("adds the two before rounding, so half minutes across calls are kept", () => {
	const clock = buildScreeningClock(5.5, OPENED);
	/** 5.5 + 4.5 = 10, not 5 + 4 = 9. */
	vi.setSystemTime(OPENED + 4.5 * MINUTE_MS);
	expect(clock.readMinutesUsed()).toBe(10);
	expect(clock.readMinutesLeft()).toBe(5);
});

it("leaves no minutes, never fewer, once the interview runs over", () => {
	const clock = buildScreeningClock(0, OPENED);
	/** 17 minutes in, past the 15: 15 − 17 would be −2, so 0 left. */
	vi.setSystemTime(OPENED + 17 * MINUTE_MS);
	expect(clock.readMinutesUsed()).toBe(17);
	expect(clock.readMinutesLeft()).toBe(0);
});

it("gives the time left exactly, which the whole minutes the agent reads round up", () => {
	const clock = buildScreeningClock(5, OPENED);
	/** 4.5 minutes in: (15 − 5) − 4.5 = 5.5 minutes, as the agent's "6 left". */
	vi.setSystemTime(OPENED + 4.5 * MINUTE_MS);
	expect(clock.readMsLeft()).toBe(5.5 * MINUTE_MS);
	expect(clock.readMinutesLeft()).toBe(6);
});

it("leaves no time, never less, once the interview runs over", () => {
	const clock = buildScreeningClock(0, OPENED);
	vi.setSystemTime(OPENED + 17 * MINUTE_MS);
	expect(clock.readMsLeft()).toBe(0);
});

it("leaves no time on joining with it all talked", () => {
	const clock = buildScreeningClock(15, OPENED);
	expect(clock.readMsLeft()).toBe(0);
	expect(clock.readMinutesLeft()).toBe(0);
});

it("reads the time anew on every call", () => {
	const clock = buildScreeningClock(0, OPENED);
	expect(clock.readMinutesUsed()).toBe(0);
	vi.setSystemTime(OPENED + 2 * MINUTE_MS);
	expect(clock.readMinutesUsed()).toBe(2);
});
