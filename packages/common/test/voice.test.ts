import { describe, expect, it } from "vitest";

import { LLM_MODELS, STT_MODELS, TTS_MODELS, VOICE_MODELS } from "@/voice";

/** `provider/model`, both lower kebab-case, e.g. `elevenlabs/flash-v2-5`. */
const MODEL_ID = /^[a-z0-9]+(-[a-z0-9]+)*\/[a-z0-9]+(-[a-z0-9]+)*$/;

describe("voice models", () => {
	it("names every model provider/model in kebab-case", () => {
		for (const id of [...STT_MODELS, ...LLM_MODELS, ...TTS_MODELS]) expect(id).toMatch(MODEL_ID);
	});

	it("defaults each slot to a model in its list", () => {
		expect(STT_MODELS).toContain(VOICE_MODELS.stt);
		expect(LLM_MODELS).toContain(VOICE_MODELS.llm);
		expect(TTS_MODELS).toContain(VOICE_MODELS.tts);
	});
});
