import { DEFAULT_VOICE, VOICE_OPTIONS } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { storedVoice } from "@/hooks/setup";

describe("storedVoice", () => {
	it("finds every setup by its stored id", () => {
		for (const option of VOICE_OPTIONS) expect(storedVoice(option.id)).toBe(option);
	});

	it("falls back to the default with nothing stored, or a setup no longer offered", () => {
		expect(storedVoice(null)).toBe(DEFAULT_VOICE);
		expect(storedVoice("retired-model")).toBe(DEFAULT_VOICE);
	});
});
