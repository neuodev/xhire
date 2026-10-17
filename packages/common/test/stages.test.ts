import { describe, expect, it } from "vitest";

import { STAGE_PRICES, STAGES, toEgp, toPiastres } from "@/stages";

describe("STAGE_PRICES", () => {
	it("prices every stage per candidate, in whole piastres", () => {
		expect(STAGES.map((stage) => STAGE_PRICES[stage])).toEqual([800, 6_000, 1_200, 22_000]);
	});
});

describe("toEgp", () => {
	it("turns piastres into pounds, fractions and signs kept", () => {
		expect(toEgp(800)).toBe(8);
		expect(toEgp(1_250)).toBe(12.5);
		expect(toEgp(-800)).toBe(-8);
	});
});

describe("toPiastres", () => {
	it("turns pounds into whole piastres, rounding what is finer", () => {
		expect(toPiastres(500)).toBe(50_000);
		expect(toPiastres(12.5)).toBe(1_250);
		expect(toPiastres(0.125)).toBe(13);
	});

	it("comes back to the same piastres from the pounds it showed", () => {
		expect(toPiastres(toEgp(1_234))).toBe(1_234);
	});
});
