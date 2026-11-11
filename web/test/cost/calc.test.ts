import { egp } from "@xhire/common";
import { describe, expect, it } from "vitest";

import {
	buildClaudeItem,
	buildConversationItem,
	buildFeeItem,
	buildSpeechConversationItem,
	convertToEgp,
	costStage,
	estimateSavings,
	priceCost,
	type Stage,
	tallyJob,
} from "@/cost/calc";
import { usd } from "@/cost/units";

/** A stage whose one item costs a dollar, 53 EGP, priced in whole pounds. */
const STAGE: Stage = {
	name: "Reading",
	items: [
		buildFeeItem({
			name: "Read",
			why: "To read",
			vendor: "anthropic",
			price: 1,
			unit: "read",
			uses: 1,
		}),
	],
	pricing: { step: 1 },
};

describe("a line item", () => {
	it("costs its price times its uses", () => {
		const item = buildFeeItem({
			name: "P",
			why: "W",
			vendor: "apify",
			price: 0.02,
			unit: "profile",
			uses: 3,
		});

		expect(item.usd).toBe(usd(0.06).units);
	});
});

describe("a Claude call", () => {
	/** A Haiku call of `input` fresh tokens and 1,000 out, nothing cached or batched. */
	const haikuCall = (input: number) =>
		buildClaudeItem({
			name: "Summary",
			why: "W",
			model: "claude-haiku-5-5",
			cache: { tokens: 0, candidates: 1 },
			tokens: { input, output: 1_000, thinking: 0 },
			batch: false,
			calls: 1,
		});

	it("is priced at its prompt's tier", () => {
		// (100,000 × 0.1 + 1,000 × 0.5) / 1,000,000 = $0.0105
		expect(haikuCall(100_000).usd).toBe(usd(0.0105).units);
		// over 100,000, five times dearer: (100,001 × 0.5 + 1,000 × 2.5) / 1,000,000 = $0.0525005
		expect(haikuCall(100_001).usd).toBe(usd(0.0525005).units);
	});
});

describe("a live Claude conversation", () => {
	it("costs the measured interview what it was billed, near enough", () => {
		const item = buildConversationItem({
			name: "Agent",
			why: "W",
			model: "claude-sonnet-5-5",
			prompt: 15_100,
			requests: 121,
			request: { input: 128, output: 199, written: 545, growth: 116 },
		});

		// 15,488 in × 2 + 80,500 written × 2.5 + 2,640,240 read × 0.1 + 24,079 out × 10
		// = 737,040 / 1,000,000 = $0.73704, against the $0.7313 billed
		expect(item.usd).toBe(usd(0.73704).units);
		expect(item.detail).toBe(
			"claude-sonnet-5-5 · 121 requests · 15.5k in + 80.5k written + 2640.2k read from cache · 24.1k out",
		);
	});

	it("reads nothing back on a single request", () => {
		const item = buildConversationItem({
			name: "Agent",
			why: "W",
			model: "claude-sonnet-5-5",
			prompt: 1_000,
			requests: 1,
			request: { input: 0, output: 0, written: 545, growth: 116 },
		});

		// the prompt written once at $2.50 per million: $0.0025
		expect(item.usd).toBe(usd(0.0025).units);
	});
});

describe("a speech-to-speech conversation", () => {
	it("bills new audio, resent audio at the cached price, and what it speaks", () => {
		const item = buildSpeechConversationItem({
			name: "Voice model",
			why: "W",
			model: "gpt-realtime-2.1",
			vendor: "openai",
			text: { input: 4, cached: 0.4, output: 24 },
			audio: { input: 32, cached: 0.4, output: 64 },
			prompt: 1_000,
			turns: 3,
			turn: { heard: 100, spoken: 200, thinking: 0 },
		});

		expect(item.usd).toBe(usd(0.05316).units);
	});

	it("bills thinking as text out", () => {
		const item = buildSpeechConversationItem({
			name: "Voice model",
			why: "W",
			model: "gemini-3.8-live-extended-thinking",
			vendor: "google",
			text: { input: 0.75, cached: 0.75, output: 4.5 },
			audio: { input: 3, cached: 3, output: 12 },
			prompt: 0,
			turns: 1,
			turn: { heard: 0, spoken: 0, thinking: 1_000_000 },
		});

		expect(item.usd).toBe(usd(4.5).units);
	});
});

describe("pricing a stage", () => {
	it("converts dollars at the rate given", () => {
		expect(convertToEgp({ amount: usd(1).units, rate: 53 })).toBe(egp(53).units);
		expect(convertToEgp({ amount: usd(2.5).units, rate: 60 })).toBe(egp(150).units);
		expect(costStage({ stage: STAGE, rate: 53 })).toBe(egp(53).units);
	});

	it("rounds a price up to its step", () => {
		const cost = egp(80.41).units;

		const price = priceCost({ cost, margin: 0.63, pricing: { step: 5 } });

		expect(price).toBe(egp(220).units);
	});
});

describe("a job", () => {
	it("adds the stages up", () => {
		const job = tallyJob({
			applicants: 10,
			funnel: [{ stage: STAGE, share: 0.5, reached: "Read" }],
			prices: [egp(106).units],
			rate: 53,
		});

		expect(job.stages.at(0)?.margin).toBe(0.5);
		// 5 candidates at 106 EGP, costing 53 each → 530 revenue, 265 cost, 265 profit, half kept
		expect(job.revenue).toBe(egp(530).units);
		expect(job.cost).toBe(egp(265).units);
		expect(job.profit).toBe(egp(265).units);
		expect(job.margin).toBe(0.5);
	});

	it("has no margin without revenue", () => {
		const job = tallyJob({
			applicants: 0,
			funnel: [{ stage: STAGE, share: 0.5, reached: "Read" }],
			prices: [egp(106).units],
			rate: 53,
		});

		expect(job.margin).toBe(0);
	});

	it("keeps a negative margin on a stage priced under its cost, and none on one given away", () => {
		const job = tallyJob({
			applicants: 10,
			funnel: [
				{ stage: STAGE, share: 1, reached: "Read" },
				{ stage: STAGE, share: 1, reached: "Read again" },
			],
			prices: [egp(50).units, egp.zero.units],
			rate: 53,
		});

		// (50 − 53) / 50 = −0.06; nothing charged → 0
		expect(job.stages.map((stage) => stage.margin)).toEqual([-0.06, 0]);
	});

	it("needs a price for every stage", () => {
		expect(() =>
			tallyJob({
				applicants: 10,
				funnel: [{ stage: STAGE, share: 1, reached: "Read" }],
				prices: [],
				rate: 53,
			}),
		).toThrow("Reading has no price");
	});
});

describe("what a company saves", () => {
	it("prices each person's hours", () => {
		const savings = estimateSavings({
			applicants: 100,
			interviewers: 2,
			tasks: [
				{ name: "CVs", role: "recruiter", minutes: 30, share: 0.5, perInterviewer: false },
				{ name: "Calls", role: "senior", minutes: 60, share: 0.05, perInterviewer: true },
			],
			salaryByRole: { recruiter: 17_600, senior: 35_200 },
			employment: { multiplier: 1, hours: 176 },
		});

		expect(savings.hours.recruiter).toBe(2_500);
		expect(savings.hours.senior).toBe(1_000);
		expect(savings.saved).toBe(egp(4_500).units);
	});
});
