import { describe, expect, it } from "vitest";

import {
	mergeCaps,
	STAGE_PRICES,
	STAGES,
	type StageCaps,
	stagePriceList,
	toEgp,
	toPiastres,
} from "@/stages";

describe("STAGE_PRICES", () => {
	it("prices every stage per candidate, in whole piastres", () => {
		expect(STAGES.map((stage) => STAGE_PRICES[stage])).toEqual([800, 6_000, 1_200, 22_000]);
	});
});

describe("stagePriceList", () => {
	it("lists every stage's price in pounds, in order", () => {
		expect(stagePriceList()).toBe(
			"candidate-analysis 8 EGP, screening-interview 60 EGP, assessment 12 EGP, technical-interview 220 EGP",
		);
	});
});

describe("mergeCaps", () => {
	const saved: StageCaps = {
		"candidate-analysis": null,
		"screening-interview": null,
		assessment: 15,
		"technical-interview": null,
	};

	it("takes the caps sent, keeping the stages left out", () => {
		expect(mergeCaps(saved, { "candidate-analysis": 100 })).toEqual({
			...saved,
			"candidate-analysis": 100,
		});
	});

	it("lifts a stage's cap sent as null", () => {
		expect(mergeCaps(saved, { assessment: null })).toEqual({ ...saved, assessment: null });
	});

	it("keeps every cap when none is sent", () => {
		expect(mergeCaps(saved, {})).toEqual(saved);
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
