import { egp } from "@xhire/common";
import { describe, expect, it } from "vitest";

import {
	claudeItem,
	companySavings,
	feeItem,
	jobEconomics,
	priceAtMargin,
	type Stage,
	speechConversationItem,
	stageCost,
	toEgp,
} from "@/cost/calc";
import { usd } from "@/cost/units";

/** A stage whose one item costs a dollar, 53 EGP, priced in whole pounds. */
const STAGE: Stage = {
	name: "Reading",
	items: [
		feeItem({
			name: "Read",
			why: "To read",
			vendor: "anthropic",
			usdPerUse: 1,
			unit: "read",
			usesPerCandidate: 1,
		}),
	],
	pricing: { roundUpTo: 1 },
};

describe("a line item", () => {
	it("costs its price times its uses", () => {
		const item = feeItem({
			name: "P",
			why: "W",
			vendor: "apify",
			usdPerUse: 0.02,
			unit: "profile",
			usesPerCandidate: 3,
		});

		expect(item.usd).toBe(usd(0.06).units);
	});
});

describe("a Claude call", () => {
	/** A Haiku call of `input` fresh tokens and 1,000 out, nothing cached or batched. */
	const haikuCall = (input: number) =>
		claudeItem({
			name: "Summary",
			why: "W",
			model: "claude-haiku-5-5",
			cachedPrefixTokens: 0,
			candidatesPerCacheWrite: 1,
			inputTokens: input,
			outputTokens: 1_000,
			thinkingTokens: 0,
			batch: false,
			callsPerCandidate: 1,
		});

	it("is priced at its prompt's tier", () => {
		// (100,000 × 0.1 + 1,000 × 0.5) / 1,000,000 = $0.0105
		expect(haikuCall(100_000).usd).toBe(usd(0.0105).units);
		// over 100,000, five times dearer: (100,001 × 0.5 + 1,000 × 2.5) / 1,000,000 = $0.0525005
		expect(haikuCall(100_001).usd).toBe(usd(0.0525005).units);
	});
});

describe("a speech-to-speech conversation", () => {
	it("bills new audio, resent audio at the cached price, and what it speaks", () => {
		const item = speechConversationItem({
			name: "Voice model",
			why: "W",
			model: "gpt-realtime-2.1",
			vendor: "openai",
			text: { input: 4, cached: 0.4, output: 24 },
			audio: { input: 32, cached: 0.4, output: 64 },
			promptTokens: 1_000,
			turns: 3,
			heardTokensPerTurn: 100,
			spokenTokensPerTurn: 200,
			thinkingTokensPerTurn: 0,
		});

		expect(item.usd).toBe(usd(0.05316).units);
	});

	it("bills thinking as text out", () => {
		const item = speechConversationItem({
			name: "Voice model",
			why: "W",
			model: "gemini-3.8-live-extended-thinking",
			vendor: "google",
			text: { input: 0.75, cached: 0.75, output: 4.5 },
			audio: { input: 3, cached: 3, output: 12 },
			promptTokens: 0,
			turns: 1,
			heardTokensPerTurn: 0,
			spokenTokensPerTurn: 0,
			thinkingTokensPerTurn: 1_000_000,
		});

		expect(item.usd).toBe(usd(4.5).units);
	});
});

describe("pricing a stage", () => {
	it("converts dollars at the rate given", () => {
		expect(toEgp({ amount: usd(1).units, usdToEgp: 53 })).toBe(egp(53).units);
		expect(toEgp({ amount: usd(2.5).units, usdToEgp: 60 })).toBe(egp(150).units);
		expect(stageCost({ stage: STAGE, usdToEgp: 53 })).toBe(egp(53).units);
	});

	it("rounds a price up to its step", () => {
		const cost = egp(80.41).units;

		const price = priceAtMargin({ cost, grossMargin: 0.63, pricing: { roundUpTo: 5 } });

		expect(price).toBe(egp(220).units);
	});
});

describe("a job", () => {
	it("adds the stages up", () => {
		const job = jobEconomics({
			applicants: 10,
			funnel: [{ stage: STAGE, share: 0.5, reached: "Read" }],
			prices: [egp(106).units],
			usdToEgp: 53,
		});

		expect(job.stages.at(0)?.grossMargin).toBe(0.5);
		// 5 candidates at 106 EGP, costing 53 each → 530 revenue, 265 cost, 265 profit, half kept
		expect(job.revenue).toBe(egp(530).units);
		expect(job.cost).toBe(egp(265).units);
		expect(job.profit).toBe(egp(265).units);
		expect(job.margin).toBe(0.5);
	});

	it("has no margin without revenue", () => {
		const job = jobEconomics({
			applicants: 0,
			funnel: [{ stage: STAGE, share: 0.5, reached: "Read" }],
			prices: [egp(106).units],
			usdToEgp: 53,
		});

		expect(job.margin).toBe(0);
	});

	it("keeps a negative margin on a stage priced under its cost, and none on one given away", () => {
		const job = jobEconomics({
			applicants: 10,
			funnel: [
				{ stage: STAGE, share: 1, reached: "Read" },
				{ stage: STAGE, share: 1, reached: "Read again" },
			],
			prices: [egp(50).units, egp.zero.units],
			usdToEgp: 53,
		});

		// (50 − 53) / 50 = −0.06; nothing charged → 0
		expect(job.stages.map((stage) => stage.grossMargin)).toEqual([-0.06, 0]);
	});

	it("needs a price for every stage", () => {
		expect(() =>
			jobEconomics({
				applicants: 10,
				funnel: [{ stage: STAGE, share: 1, reached: "Read" }],
				prices: [],
				usdToEgp: 53,
			}),
		).toThrow("Reading has no price");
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
