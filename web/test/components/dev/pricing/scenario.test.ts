import { describe, expect, it } from "vitest";

import {
	readMostCandidates,
	START,
	setAllMargins,
	setApplicants,
	setCostRate,
	setCount,
	setPriceRate,
} from "@/components/dev/pricing/scenario";
import { ScenarioSchema } from "@/cost/scenario";
import { computeShareByStage, simulate } from "@/cost/simulate";

/** The start, at 100 applicants: 40 called, 20 assessed, 5 interviewed. */
const scenario = START;

describe("the candidates at each stage", () => {
	it("start at the model's expected shares of the usual applicants", () => {
		expect(scenario.applicants).toBe(100);
		expect(scenario.countByStage).toEqual({ called: 40, assessed: 20, interviewed: 5 });
		expect(computeShareByStage(scenario)).toEqual({
			called: 0.4,
			assessed: 0.2,
			interviewed: 0.05,
		});
	});

	it("take any number up to the stage before, leaving the others as they were", () => {
		expect(setCount(scenario, "assessed", 33).countByStage).toEqual({
			called: 40,
			assessed: 33,
			interviewed: 5,
		});
		expect(setCount(scenario, "called", 97).countByStage).toEqual({
			called: 97,
			assessed: 20,
			interviewed: 5,
		});
	});

	it("are kept between 1 and the stage before", () => {
		expect(setCount(scenario, "assessed", 90).countByStage.assessed).toBe(40);
		expect(setCount(scenario, "called", 0).countByStage).toEqual({
			called: 1,
			assessed: 1,
			interviewed: 1,
		});
		expect(readMostCandidates(scenario)).toEqual({ called: 100, assessed: 40, interviewed: 20 });
	});

	it("bring a later stage down only where it would hold more", () => {
		expect(setCount(scenario, "called", 10).countByStage).toEqual({
			called: 10,
			assessed: 10,
			interviewed: 5,
		});
	});

	it("stay as they were as the applicants change, unless they would hold more", () => {
		expect(setApplicants(scenario, 250).countByStage).toEqual(scenario.countByStage);
		expect(setApplicants(scenario, 30).countByStage).toEqual({
			called: 30,
			assessed: 20,
			interviewed: 5,
		});
		expect(setApplicants(scenario, 0)).toMatchObject({
			applicants: 1,
			countByStage: { called: 1, assessed: 1, interviewed: 1 },
		});
	});
});

describe("the exchange rates", () => {
	it("open on today's for costs and ours for prices", () => {
		expect(scenario.rate).toEqual({ cost: 54, price: 60 });
	});

	it("raise the pricing rate along with today's, never lowering it", () => {
		expect(setCostRate(scenario, 58).rate).toEqual({ cost: 58, price: 60 });
		expect(setCostRate(scenario, 65).rate).toEqual({ cost: 65, price: 65 });
	});

	it("keep the pricing rate at today's or above", () => {
		expect(setPriceRate(scenario, 65).rate).toEqual({ cost: 54, price: 65 });
		expect(setPriceRate(scenario, 50).rate).toEqual({ cost: 54, price: 54 });
	});

	it("cost at today's rate and price the presets against the higher one", () => {
		const atToday = setPriceRate(scenario, 54);
		const presetAtToday = simulate(setAllMargins(atToday, 0.5));
		const presetAgainstOurs = simulate(setAllMargins(scenario, 0.5));
		expect(presetAgainstOurs.job.cost).toBe(presetAtToday.job.cost);
		expect(presetAgainstOurs.job.revenue).toBeGreaterThan(presetAtToday.job.revenue);
		expect(presetAgainstOurs.job.margin).toBeGreaterThan(0.5);
	});

	it("cost the same job at the pricing rate as the worst case, at the same prices", () => {
		const outcome = simulate(scenario);
		expect(outcome.worst.revenue).toBe(outcome.job.revenue);
		expect(outcome.worst.cost).toBeGreaterThan(outcome.job.cost);
		expect(outcome.worst.margin).toBeLessThan(outcome.job.margin);
		const even = simulate(setPriceRate(scenario, 54));
		expect(even.worst).toEqual(even.job);
	});
});

describe("ScenarioSchema", () => {
	it("refuses prices set against a rate under today's", () => {
		const under = { ...scenario, rate: { cost: 60, price: 54 } };
		expect(ScenarioSchema.safeParse(under).success).toBe(false);
	});

	it("takes the start, and refuses a stage holding more than the one before it", () => {
		expect(ScenarioSchema.safeParse(scenario).success).toBe(true);
		const reversed = { ...scenario, countByStage: { called: 40, assessed: 50, interviewed: 5 } };
		expect(ScenarioSchema.safeParse(reversed).success).toBe(false);
		const none = { ...scenario, countByStage: { called: 40, assessed: 20, interviewed: 0 } };
		expect(ScenarioSchema.safeParse(none).success).toBe(false);
	});
});
