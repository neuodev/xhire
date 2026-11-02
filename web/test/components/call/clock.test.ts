import { describe, expect, it } from "vitest";

import { clockShare, clockText, remainingAt } from "@/components/call/clock";

describe("remainingAt", () => {
	it("counts down from when the agent's word arrived", () => {
		expect(remainingAt({ remaining: 330_000, at: 1000 }, 4000)).toBe(327_000);
	});

	it("leaves no time, never less, once it has run out", () => {
		expect(remainingAt({ remaining: 2000, at: 1000 }, 9000)).toBe(0);
	});
});

describe("clockText", () => {
	it.each([
		[900_000, "15:00"],
		[330_000, "5:30"],
		[329_400, "5:30"],
		[61_000, "1:01"],
		[500, "0:01"],
		[0, "0:00"],
	])("reads %i ms as %s", (remaining, text) => {
		expect(clockText(remaining)).toBe(text);
	});
});

describe("clockShare", () => {
	it.each([
		[900_000, 1],
		[450_000, 0.5],
		[0, 0],
	])("reads %i ms as %d of the interview", (remaining, share) => {
		expect(clockShare(remaining)).toBe(share);
	});

	it("never shows more than the whole interview", () => {
		expect(clockShare(1_000_000)).toBe(1);
	});
});
