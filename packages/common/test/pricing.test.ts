import { describe, expect, it } from "vitest";

import { costOf, MODELS, textOnly } from "@/pricing";

const none = {
	inputTokens: 0,
	outputTokens: 0,
	cacheWriteTokens: 0,
	cacheReadTokens: 0,
	audioMs: 0,
	characters: 0,
};

describe("costOf", () => {
	it("prices Clef's input tokens, the only ones it bills", () => {
		expect(costOf({ ...none, inputTokens: 26_050 }, MODELS.clef.prices, "direct")).toBeCloseTo(
			0.006252,
			9,
		);
	});

	it("prices every kind of token Claude bills, each at its own rate", () => {
		const used = {
			...none,
			inputTokens: 1_000_000,
			outputTokens: 100_000,
			cacheWriteTokens: 200_000,
			cacheReadTokens: 2_000_000,
		};

		// 1 × $2 + 0.1 × $10 + 0.2 × $2.5 + 2 × $0.2 = $3.90
		expect(costOf(used, MODELS["claude-sonnet-5-5"].prices, "direct")).toBeCloseTo(3.9, 9);
	});

	it("halves the cost of a request sent through the Batch API", () => {
		const used = { ...none, inputTokens: 10_000, outputTokens: 4_000 };

		// (10,000 × $2 + 4,000 × $10) / 1,000,000 × 0.5 = $0.03
		expect(costOf(used, MODELS["claude-sonnet-5-5"].prices, "batch")).toBeCloseTo(0.03, 9);
	});

	it("prices the minutes of audio speech-to-text listens to", () => {
		const used = { ...none, audioMs: 90_000 };

		// 90,000 / 60,000 × $0.39 / 60 = $0.00975
		const prices = MODELS["elevenlabs/scribe-v2-realtime"].prices;
		expect(costOf(used, prices, "direct")).toBeCloseTo(0.00975, 9);
	});

	it("prices the characters text-to-speech speaks", () => {
		const used = { ...none, characters: 250 };

		// 250 / 1,000 × $0.04 = $0.01
		const prices = MODELS["elevenlabs/eleven-v4-turbo"].prices;
		expect(costOf(used, prices, "direct")).toBeCloseTo(0.01, 9);
	});

	it("costs nothing for nothing", () => {
		expect(costOf(none, MODELS["claude-opus-5-5"].prices, "direct")).toBe(0);
	});
});

describe("textOnly", () => {
	it("uses no audio and no characters beside the tokens", () => {
		const tokens = { inputTokens: 1, outputTokens: 2, cacheWriteTokens: 3, cacheReadTokens: 4 };

		expect(textOnly(tokens)).toEqual({ ...tokens, audioMs: 0, characters: 0 });
	});
});
