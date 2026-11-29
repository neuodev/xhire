import { afterEach, describe, expect, it, vi } from "vitest";

import { buildTimers, clock, msOf, secondsOf, sleep } from "@/time";

afterEach(() => {
	vi.useRealTimers();
});

describe("clock", () => {
	it("reads seconds as minutes and seconds, past an hour too", () => {
		expect(clock(5)).toBe("0:05");
		expect(clock(872.6)).toBe("14:32");
		expect(clock(3_725)).toBe("62:05");
	});
});

describe("secondsOf", () => {
	it("gives a duration in seconds, fractions kept", () => {
		expect(secondsOf("10m")).toBe(600);
		expect(secondsOf("400d")).toBe(34_560_000);
		expect(secondsOf(1_500)).toBe(1.5);
	});
});

describe("msOf", () => {
	it("reads a duration written with its unit", () => {
		expect(msOf("500ms")).toBe(500);
		expect(msOf("2s")).toBe(2_000);
		expect(msOf("1.5 minutes")).toBe(90_000);
	});

	it("takes a number as milliseconds already", () => {
		expect(msOf(2_000)).toBe(2_000);
	});
});

describe("sleep", () => {
	it("resolves once the duration has passed, and not before", async () => {
		vi.useFakeTimers();
		const done = vi.fn();

		void sleep("2s").then(done);
		await vi.advanceTimersByTimeAsync(1_999);
		expect(done).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1);

		expect(done).toHaveBeenCalledOnce();
	});
});

describe("buildTimers", () => {
	it("runs each timer once its duration has passed, and not before", async () => {
		vi.useFakeTimers();
		const timers = buildTimers();
		const ask = vi.fn();
		const end = vi.fn();

		timers.after("6m", ask);
		timers.after(480_000, end);
		await vi.advanceTimersByTimeAsync(360_000 - 1);
		expect(ask).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1);
		expect(ask).toHaveBeenCalledOnce();
		await vi.advanceTimersByTimeAsync(120_000);

		expect(end).toHaveBeenCalledOnce();
	});

	it("cancels one timer alone, leaving the others", async () => {
		vi.useFakeTimers();
		const timers = buildTimers();
		const opening = vi.fn();
		const limit = vi.fn();

		const cancel = timers.after("17m", opening);
		timers.after("15m", limit);
		cancel();
		await vi.advanceTimersByTimeAsync(17 * 60_000);

		expect(opening).not.toHaveBeenCalled();
		expect(limit).toHaveBeenCalledOnce();
	});

	it("cancels every timer still to run as it is cleared, and schedules none after", async () => {
		vi.useFakeTimers();
		const timers = buildTimers();
		const ask = vi.fn();
		const late = vi.fn();

		timers.after("6m", ask);
		await vi.advanceTimersByTimeAsync(3 * 60_000);
		timers.clear();
		const cancel = timers.after("1s", late);
		cancel();
		await vi.advanceTimersByTimeAsync(10 * 60_000);

		expect(ask).not.toHaveBeenCalled();
		expect(late).not.toHaveBeenCalled();
	});
});
