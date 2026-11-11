import { describe, expect, it } from "vitest";

import { costOf, MODELS, pricesFor, textOnly } from "@/pricing";

const none = {
	inputTokens: 0,
	outputTokens: 0,
	cacheWriteTokens: 0,
	cacheReadTokens: 0,
	audioMs: 0,
	characters: 0,
};

describe("pricesFor", () => {
	const tokens = { inputTokens: 0, outputTokens: 0, cacheWriteTokens: 0, cacheReadTokens: 0 };
	const FIRST = { input: 0.1, output: 0.5, cacheWrite: 0.125, cacheRead: 0.01 };
	const SECOND = { input: 0.5, output: 2.5, cacheWrite: 0.625, cacheRead: 0.05 };

	it("has one set of rates for a model with no tiers, whatever the prompt", () => {
		const long = { ...tokens, inputTokens: 500_000 };
		expect(pricesFor("claude-sonnet-5-5", { tokens: long })).toEqual({
			input: 2,
			output: 10,
			cacheWrite: 2.5,
			cacheRead: 0.1,
			audio: 0,
			characters: 0,
		});
	});

	it("moves to Haiku's higher prices only over 100,000 prompt tokens", () => {
		const at = { ...tokens, inputTokens: 100_000 };
		const over = { ...tokens, inputTokens: 100_001 };
		expect(pricesFor("claude-haiku-5-5", { tokens: at })).toMatchObject(FIRST);
		expect(pricesFor("claude-haiku-5-5", { tokens: over })).toMatchObject(SECOND);
	});

	it("moves to Luna's higher prices only over 272,000 prompt tokens", () => {
		const at = { ...tokens, inputTokens: 272_000 };
		const over = { ...tokens, inputTokens: 272_001 };
		expect(pricesFor("gpt-6-luna", { tokens: at })).toMatchObject(FIRST);
		expect(pricesFor("gpt-6-luna", { tokens: over })).toMatchObject({
			input: 0.2,
			output: 0.75,
			cacheWrite: 0.25,
			cacheRead: 0.02,
		});
		expect(MODELS["gpt-6-luna"].provider).toBe("openai");
	});

	it("bills a Workers AI model's cache writes as input, and its cache reads as input without a cache", () => {
		expect(pricesFor("@cf/moonshotai/kimi-k2.6")).toMatchObject({
			input: 0.95,
			cacheWrite: 0.95,
			cacheRead: 0.16,
			output: 4,
		});
		expect(pricesFor("@cf/google/gemma-4-26b-a4b-it")).toMatchObject({
			input: 0.1,
			cacheWrite: 0.1,
			cacheRead: 0.1,
			output: 0.3,
		});
		expect(MODELS["@cf/google/gemma-4-26b-a4b-it"].provider).toBe("cloudflare");
	});

	it("counts cache reads and writes in the prompt, but not the output", () => {
		const cached = { ...tokens, inputTokens: 1, cacheWriteTokens: 50_000, cacheReadTokens: 50_000 };
		const written = { ...tokens, inputTokens: 1_000, outputTokens: 200_000 };
		expect(pricesFor("claude-haiku-5-5", { tokens: cached })).toMatchObject(SECOND);
		expect(pricesFor("claude-haiku-5-5", { tokens: written })).toMatchObject(FIRST);
	});

	it("has the first tier's prices for an estimate, with no tokens yet", () => {
		expect(pricesFor("claude-haiku-5-5")).toMatchObject(FIRST);
	});

	it("charges speech-to-text by the minute, and no tokens", () => {
		expect(pricesFor("elevenlabs/scribe-v2-realtime")).toEqual({
			input: 0,
			output: 0,
			cacheWrite: 0,
			cacheRead: 0,
			audio: 0.39 / 60,
			characters: 0,
		});
	});

	it("charges Gemini's speech-to-text by the minute, though it bills in tokens", () => {
		const prices = pricesFor("google/gemini-3.5-transcribe-live", { at: Date.UTC(2026, 10, 2) });
		expect(prices.audio).toBeCloseTo(0.005 + 0.004, 12);
		expect(prices.input).toBe(0);
		expect(MODELS["google/gemini-3.5-transcribe-live"].pricing.tokens).toEqual({
			input: 3.5,
			output: 21,
		});
	});

	it("charges text-to-speech per 1,000 characters", () => {
		expect(pricesFor("elevenlabs/eleven-v4-turbo")).toMatchObject({ characters: 0.04, audio: 0 });
	});

	it.each([
		["google/gemini-3.8-flash-tts", 9, 18],
		["google/gemini-3.8-flash-lite-tts", 6, 12],
	] as const)("doubles %s's prices on 2027-01-01, UTC", (model, before, after) => {
		const lastMoment = Date.UTC(2027, 0, 1) - 1;
		const firstMoment = Date.UTC(2027, 0, 1);

		expect(pricesFor(model, { at: lastMoment })).toMatchObject({ input: 0.5, output: before });
		expect(pricesFor(model, { at: firstMoment })).toMatchObject({ input: 1, output: after });
	});

	it("doubles Gemini's speech-to-text on 2027-01-01, UTC, by the minute and by the token", () => {
		const model = "google/gemini-3.5-transcribe-live";
		const lastMoment = Date.UTC(2027, 0, 1) - 1;
		const firstMoment = Date.UTC(2027, 0, 1);

		expect(pricesFor(model, { at: lastMoment }).audio).toBeCloseTo(0.005 + 0.004, 12);
		expect(pricesFor(model, { at: firstMoment }).audio).toBeCloseTo(0.01 + 0.008, 12);
		expect(MODELS[model].next.pricing.tokens).toEqual({ input: 7, output: 42 });
	});

	it("estimates at the last price announced", () => {
		expect(pricesFor("google/gemini-3.8-flash-tts")).toMatchObject({ input: 1, output: 18 });
	});

	it("takes a time on a model whose price is not changing, to no effect", () => {
		expect(pricesFor("elevenlabs/eleven-v4-turbo", { at: 0 })).toMatchObject({ characters: 0.04 });
	});
});

describe("costOf", () => {
	it("charges Gemini's speech for its text in and its audio out", () => {
		const used = { ...none, inputTokens: 28, outputTokens: 147 };
		const prices = pricesFor("google/gemini-3.8-flash-tts", { at: Date.UTC(2026, 10, 2) });

		expect(costOf(used, prices, "direct")).toBeCloseTo(0.001337, 9);
	});

	it("prices Clef's input tokens, the only ones it bills", () => {
		expect(costOf({ ...none, inputTokens: 26_050 }, pricesFor("clef"), "direct")).toBeCloseTo(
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

		// 1 × $2 + 0.1 × $10 + 0.2 × $2.5 + 2 × $0.1 = $3.70
		expect(costOf(used, pricesFor("claude-sonnet-5-5"), "direct")).toBeCloseTo(3.7, 9);
	});

	it("halves the cost of a request sent through the Batch API", () => {
		const used = { ...none, inputTokens: 10_000, outputTokens: 4_000 };

		// (10,000 × $2 + 4,000 × $10) / 1,000,000 × 0.5 = $0.03
		expect(costOf(used, pricesFor("claude-sonnet-5-5"), "batch")).toBeCloseTo(0.03, 9);
	});

	it("prices the minutes of audio speech-to-text listens to", () => {
		const used = { ...none, audioMs: 90_000 };

		// 90,000 / 60,000 × $0.39 / 60 = $0.00975
		const prices = pricesFor("elevenlabs/scribe-v2-realtime");
		expect(costOf(used, prices, "direct")).toBeCloseTo(0.00975, 9);
	});

	it("prices Gemini's speech-to-text at Google's per-minute rates, in and out", () => {
		const used = { ...none, audioMs: 90_000 };

		// 90,000 / 60,000 × ($0.005 + $0.004) = $0.0135
		const prices = pricesFor("google/gemini-3.5-transcribe-live", { at: Date.UTC(2026, 10, 2) });
		expect(costOf(used, prices, "direct")).toBeCloseTo(0.0135, 9);
	});

	it("prices the characters text-to-speech speaks", () => {
		const used = { ...none, characters: 250 };

		// 250 / 1,000 × $0.04 = $0.01
		const prices = pricesFor("elevenlabs/eleven-v4-turbo");
		expect(costOf(used, prices, "direct")).toBeCloseTo(0.01, 9);
	});

	it("costs nothing for nothing", () => {
		expect(costOf(none, pricesFor("claude-opus-5-5"), "direct")).toBe(0);
	});
});

describe("textOnly", () => {
	it("uses no audio and no characters beside the tokens", () => {
		const tokens = { inputTokens: 1, outputTokens: 2, cacheWriteTokens: 3, cacheReadTokens: 4 };

		expect(textOnly(tokens)).toEqual({ ...tokens, audioMs: 0, characters: 0 });
	});
});
