import { egp } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { COST_OF_ONE_TECHNICAL_INTERVIEW, countSeatsPerStage, sumFunds } from "@/gates/seats";

/** A job with no cap on any stage. */
const NO_CAPS = { analysis: null, screening: null, assessment: null, technical: null };

/** More credit than any target needs. */
const PLENTY = egp(1_000_000).units;

describe("sumFunds", () => {
	it("adds what the job has spent or holds to the credit still available", () => {
		const funds = sumFunds({
			available: egp(3_000).units,
			chargedCountByStage: { analysis: 10, screening: 2, assessment: 0, technical: 0 },
		});

		expect(funds).toBe(egp(3_320).units);
	});
});

describe("countSeatsPerStage", () => {
	it("prices one technical interview and the seats that reach it at 1,085 EGP", () => {
		expect(COST_OF_ONE_TECHNICAL_INTERVIEW).toEqual(egp(1_085));
	});

	it("takes as many technical interviews as the credit affords", () => {
		expect(countSeatsPerStage({ capByStage: NO_CAPS, funds: egp(5_000).units })).toEqual({
			analysis: 80,
			screening: 24,
			assessment: 12,
			technical: 4,
		});
	});

	it("counts only whole technical interviews", () => {
		expect(countSeatsPerStage({ capByStage: NO_CAPS, funds: egp(2_169).units }).technical).toBe(1);
	});

	it("sizes the other stages for a technical cap the credit can pay for", () => {
		expect(
			countSeatsPerStage({ capByStage: { ...NO_CAPS, technical: 20 }, funds: PLENTY }),
		).toEqual({
			analysis: 400,
			screening: 120,
			assessment: 60,
			technical: 20,
		});
	});

	it("shrinks the funnel to what the credit affords", () => {
		expect(countSeatsPerStage({ capByStage: NO_CAPS, funds: egp(2_500).units })).toEqual({
			analysis: 40,
			screening: 12,
			assessment: 6,
			technical: 2,
		});
	});

	it("gives no seats with less credit than one technical interview costs", () => {
		expect(countSeatsPerStage({ capByStage: NO_CAPS, funds: egp(1_084).units })).toEqual({
			analysis: 0,
			screening: 0,
			assessment: 0,
			technical: 0,
		});
	});

	it("takes the other stages' seats from a cap, keeping the cap as it is", () => {
		expect(
			countSeatsPerStage({ capByStage: { ...NO_CAPS, assessment: 9 }, funds: PLENTY }),
		).toEqual({
			analysis: 60,
			screening: 18,
			assessment: 9,
			technical: 3,
		});
	});

	it("sizes the other stages for what a large cap allows", () => {
		expect(
			countSeatsPerStage({ capByStage: { ...NO_CAPS, assessment: 40 }, funds: PLENTY }),
		).toEqual({
			analysis: 260,
			screening: 78,
			assessment: 40,
			technical: 13,
		});
	});

	it("uses every cap when all are set, even with no credit", () => {
		const capByStage = { analysis: 7, screening: 5, assessment: 3, technical: 2 };

		expect(countSeatsPerStage({ capByStage, funds: egp.zero.units })).toEqual(capByStage);
	});
});
