import { describe, expect, it } from "vitest";

import { mergeCaps, PRICE_BY_STAGE, STAGES, type StageCaps, stagePriceList } from "@/stages";

describe("PRICE_BY_STAGE", () => {
	it("prices every stage per candidate, in whole piastres", () => {
		const units = STAGES.map((stage) => PRICE_BY_STAGE[stage].units);

		expect(units).toEqual([2_000, 6_000, 3_500, 22_000]);
	});
});

describe("stagePriceList", () => {
	it("lists every stage's price in pounds, in order", () => {
		expect(stagePriceList()).toBe(
			"analysis 20 EGP, screening 60 EGP, assessment 35 EGP, technical 220 EGP",
		);
	});
});

describe("mergeCaps", () => {
	const saved: StageCaps = {
		analysis: null,
		screening: null,
		assessment: 15,
		technical: null,
	};

	it("takes the caps sent, keeping the stages left out", () => {
		expect(mergeCaps(saved, { analysis: 100 })).toEqual({ ...saved, analysis: 100 });
	});

	it("lifts a stage's cap sent as null", () => {
		expect(mergeCaps(saved, { assessment: null })).toEqual({ ...saved, assessment: null });
	});

	it("keeps every cap when none is sent", () => {
		expect(mergeCaps(saved, {})).toEqual(saved);
	});
});
