import { describe, expect, it } from "vitest";

import { computeShareLeft, formatTimeLeft, readMsLeft } from "@/components/call/clock";

describe("readMsLeft", () => {
	it("counts down from when the agent's word arrived", () => {
		expect(readMsLeft({ reading: { remaining: 330_000, at: 1000 }, now: 4000 })).toBe(327_000);
	});

	it("leaves no time, never less, once it has run out", () => {
		expect(readMsLeft({ reading: { remaining: 2000, at: 1000 }, now: 9000 })).toBe(0);
	});
});

describe("formatTimeLeft", () => {
	it.each([
		[3_600_000, "60:00"],
		[900_000, "15:00"],
		[330_000, "5:30"],
		[329_400, "5:30"],
		[61_000, "1:01"],
		[500, "0:01"],
		[0, "0:00"],
	])("reads %i ms as %s", (remaining, text) => {
		expect(formatTimeLeft(remaining)).toBe(text);
	});
});

describe("computeShareLeft", () => {
	it.each([
		[900_000, 15, 1],
		[450_000, 15, 0.5],
		[1_800_000, 60, 0.5],
		[0, 15, 0],
	])("reads %i ms of %i minutes as %d of the interview", (remaining, minutes, share) => {
		expect(computeShareLeft({ remaining, minutes })).toBe(share);
	});

	it("never shows more than the whole interview", () => {
		expect(computeShareLeft({ remaining: 1_000_000, minutes: 15 })).toBe(1);
	});
});
