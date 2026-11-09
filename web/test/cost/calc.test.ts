import { egp } from "@xhire/common";
import { describe, expect, it } from "vitest";

import {
	companySavings,
	container,
	fee,
	jobEconomics,
	marginFor,
	priceAtMargin,
	type Stage,
	stageCost,
	toEgp,
} from "@/cost/calc";
import { usd } from "@/cost/units";

/** A stage whose one item costs a dollar, 55.65 EGP, priced in whole pounds. */
const STAGE: Stage = {
	name: "Reading",
	items: [fee({ name: "Read", why: "To read", usdPerUse: 1, unit: "read", usesPerCandidate: 1 })],
	pricing: { roundUpTo: 1 },
};

describe("a line item", () => {
	it("costs its price times its uses", () => {
		const item = fee({
			name: "P",
			why: "W",
			usdPerUse: 0.02,
			unit: "profile",
			usesPerCandidate: 3,
		});

		expect(item.usd).toBe(usd(0.06).units);
	});

	it("bills a container's memory all along and its CPU while busy", () => {
		const item = container({
			name: "C",
			why: "W",
			instance: "lite",
			seconds: 120,
			busyShare: 0.5,
		});

		expect(item.usd).toBe(usd(0.00015).units);
	});
});

describe("pricing a stage", () => {
	it("converts dollars with the card's surcharge", () => {
		expect(toEgp(usd(1).units)).toBe(egp(55.65).units);
		expect(stageCost(STAGE)).toBe(egp(55.65).units);
	});

	it("rounds a price up to its step", () => {
		const cost = egp(80.41).units;

		const price = priceAtMargin({ cost, grossMargin: 0.63, pricing: { roundUpTo: 5 } });

		expect(price).toBe(egp(220).units);
	});

	it("finds the whole-percent margin of a price, and none under cost", () => {
		expect(marginFor({ stage: STAGE, price: egp(220) })).toBe(0.74);
		expect(marginFor({ stage: STAGE, price: egp(10) })).toBe(0);
	});
});

describe("a job", () => {
	it("adds the stages up and takes its slice of the monthly bills", () => {
		const job = jobEconomics({
			applicants: 10,
			funnel: [{ stage: STAGE, share: 0.5, reached: "Read" }],
			jobsPerMonth: 10,
			grossMargins: [0.5],
		});

		expect(job.revenue).toBe(egp(560).units);
		expect(job.overhead).toBe(egp(306.02).units);
		expect(job.cost).toBe(egp(584.27).units);
		expect(job.profit).toBe(egp(-24.27).units);
		expect(job.margin).toBe(-0.04);
	});

	it("has no margin without revenue", () => {
		const job = jobEconomics({
			applicants: 0,
			funnel: [{ stage: STAGE, share: 0.5, reached: "Read" }],
			jobsPerMonth: 10,
			grossMargins: [0.5],
		});

		expect(job.margin).toBe(0);
	});
});

describe("what a company saves", () => {
	it("prices each person's hours", () => {
		const savings = companySavings({
			applicants: 100,
			interviewers: 2,
			tasks: [
				{ name: "CVs", who: "recruiter", minutes: 30, share: 0.5, perInterviewer: false },
				{ name: "Calls", who: "senior", minutes: 60, share: 0.05, perInterviewer: true },
			],
			people: { recruiter: { monthlySalary: 17_600 }, senior: { monthlySalary: 35_200 } },
			employment: { employerCostMultiplier: 1, workingHoursPerMonth: 176 },
		});

		expect(savings.recruiterHours).toBe(2_500);
		expect(savings.seniorHours).toBe(1_000);
		expect(savings.saved).toBe(egp(4_500).units);
	});
});
