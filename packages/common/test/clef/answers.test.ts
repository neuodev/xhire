import { describe, expect, it } from "vitest";

import { bestOption, rankOptions } from "@/clef/answers";

describe("rankOptions", () => {
	it("puts the likeliest first", () => {
		expect(rankOptions({ mid: 0.2, senior: 0.8 })).toEqual([
			{ option: "senior", probability: 0.8 },
			{ option: "mid", probability: 0.2 },
		]);
	});
});

describe("bestOption", () => {
	it("picks the likeliest", () => {
		expect(bestOption({ mid: 0.2, senior: 0.8 })).toEqual({ option: "senior", probability: 0.8 });
	});

	it("has none without an answer", () => {
		expect(bestOption(undefined)).toBeNull();
		expect(bestOption({})).toBeNull();
	});
});
