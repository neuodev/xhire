import { expect, it } from "vitest";

import {
	DEFAULT_VOICE,
	LLM_MODELS,
	STT_MODELS,
	TTS_MODELS,
	VOICE_MODELS,
	VOICE_OPTIONS,
	VoiceSetupSchema,
} from "@/voice";

it("runs on our own speech-to-text, Haiku and text-to-speech by default", () => {
	expect(DEFAULT_VOICE.setup).toEqual({
		kind: "pipeline",
		stt: "elevenlabs/scribe-v2-realtime",
		llm: "claude-haiku-5-5",
		tts: "elevenlabs/eleven-v4-turbo",
	});
	expect(VOICE_OPTIONS.at(0)).toBe(DEFAULT_VOICE);
});

it("offers each setup once, every one valid", () => {
	const ids = VOICE_OPTIONS.map(({ id }) => id);

	expect(ids).toEqual(["pipeline-haiku", "pipeline-sonnet", "realtime", "live"]);
	for (const option of VOICE_OPTIONS)
		expect(VoiceSetupSchema.parse(option.setup)).toEqual(option.setup);
});

it("refuses a setup that is not one of ours", () => {
	const pipeline = { kind: "pipeline", ...VOICE_MODELS };

	expect(VoiceSetupSchema.safeParse({ ...pipeline, llm: "gpt-6" }).success).toBe(false);
	expect(VoiceSetupSchema.safeParse({ ...pipeline, stt: "whisper" }).success).toBe(false);
	expect(VoiceSetupSchema.safeParse({ ...pipeline, tts: "marin" }).success).toBe(false);
	expect(VoiceSetupSchema.safeParse({ kind: "pipeline", llm: VOICE_MODELS.llm }).success).toBe(
		false,
	);
	expect(VoiceSetupSchema.safeParse({ kind: "live", model: "gpt-6" }).success).toBe(false);
});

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
