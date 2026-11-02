import { DEFAULT_VOICE, VOICE_OPTIONS } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { markedVoice, modelVoice, storedVoice } from "@/hooks/setup";

/** The options of Gemini's extended thinking, as the palette groups them. */
const thinkingOptions = VOICE_OPTIONS.filter(
	({ model }) => model === "Gemini Live (gemini-3.8-live-extended-thinking)",
);

describe("markedVoice", () => {
	it("finds the model's option with this voice and thinking", () => {
		const marked = { voice: "kore", thinking: "high" };

		expect(markedVoice(thinkingOptions, marked)?.id).toBe(
			"gemini-3.8-live-extended-thinking-kore-high",
		);
	});

	it("finds a voice with no thinking on a model that has none", () => {
		const marked = { voice: "puck", thinking: null };

		expect(markedVoice(geminiOptions, marked)?.id).toBe("gemini-3.8-live-puck");
	});

	it("finds nothing for a pair the model does not offer", () => {
		expect(markedVoice(geminiOptions, { voice: "puck", thinking: "low" })).toBeUndefined();
		expect(markedVoice(thinkingOptions, { voice: "puck", thinking: null })).toBeUndefined();
	});
});

/** The options of the Gemini model with this label, as the palette groups them. */
const geminiOptions = VOICE_OPTIONS.filter(
	({ model }) => model === "Gemini Live (gemini-3.8-live)",
);

describe("modelVoice", () => {
	it("keeps the voice already picked, while it is this model's", () => {
		const kore = storedVoice("gemini-3.8-live-kore");

		expect(modelVoice(geminiOptions, kore)).toBe(kore);
	});

	it("takes the model's default when another model is picked", () => {
		expect(modelVoice(geminiOptions, DEFAULT_VOICE)?.id).toBe("gemini-3.8-live-puck");
	});

	it("has nothing to pick for a model with no options", () => {
		expect(modelVoice([], DEFAULT_VOICE)).toBeUndefined();
	});
});

describe("storedVoice", () => {
	it("finds every setup by its stored id", () => {
		for (const option of VOICE_OPTIONS) expect(storedVoice(option.id)).toBe(option);
	});

	it("falls back to the default with nothing stored, or a setup no longer offered", () => {
		expect(storedVoice(null)).toBe(DEFAULT_VOICE);
		expect(storedVoice("retired-model")).toBe(DEFAULT_VOICE);
	});
});
