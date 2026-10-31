import { expect, it } from "vitest";

import { LLM_MODELS, STT_MODELS, TTS_MODELS, VOICE_MODELS } from "@/voice";

it("hears with ElevenLabs Scribe v2 Realtime, the one speech-to-text model", () => {
	expect(STT_MODELS).toEqual(["elevenlabs/scribe-v2-realtime"]);
	expect(VOICE_MODELS.stt).toBe("elevenlabs/scribe-v2-realtime");
});

it("thinks with Claude Haiku, of the Claude models it may run", () => {
	expect(LLM_MODELS).toEqual(["claude-haiku-5-5", "claude-sonnet-5-5"]);
	expect(VOICE_MODELS.llm).toBe("claude-haiku-5-5");
});

it("speaks with ElevenLabs v4 Turbo", () => {
	expect(TTS_MODELS).toEqual(["elevenlabs/eleven-v4-turbo"]);
	expect(VOICE_MODELS.tts).toBe("elevenlabs/eleven-v4-turbo");
});
