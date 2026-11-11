import { expect, it } from "vitest";

import {
	DEFAULT_SETUP,
	geminiVoiceName,
	LLM_MODELS,
	STT_MODELS,
	TTS_MODELS,
	VOICE_MODELS,
	VoiceSetupSchema,
} from "@/voice";

it("runs on Gemini Transcribe, Claude Haiku and Gemini Flash TTS by default", () => {
	expect(DEFAULT_SETUP).toEqual({
		kind: "pipeline",
		stt: "google/gemini-3.5-transcribe-live",
		llm: "claude-haiku-5-5",
		tts: "google/gemini-3.8-flash-tts",
	});
	expect(VoiceSetupSchema.parse(DEFAULT_SETUP)).toEqual(DEFAULT_SETUP);
});

it("takes any pipeline the slots' models make", () => {
	for (const stt of STT_MODELS)
		for (const llm of LLM_MODELS)
			for (const tts of TTS_MODELS)
				expect(VoiceSetupSchema.safeParse({ kind: "pipeline", stt, llm, tts }).success).toBe(true);
});

it("spells a Gemini voice as Google does", () => {
	expect(geminiVoiceName("puck")).toBe("Puck");
	expect(geminiVoiceName("zubenelgenubi")).toBe("Zubenelgenubi");
});

it("refuses a setup that is not one of ours", () => {
	const pipeline = { kind: "pipeline", ...VOICE_MODELS };

	expect(VoiceSetupSchema.safeParse({ ...pipeline, llm: "gpt-6" }).success).toBe(false);
	expect(VoiceSetupSchema.safeParse({ ...pipeline, stt: "whisper" }).success).toBe(false);
	expect(VoiceSetupSchema.safeParse({ ...pipeline, tts: "marin" }).success).toBe(false);
	expect(VoiceSetupSchema.safeParse({ kind: "pipeline", llm: VOICE_MODELS.llm }).success).toBe(
		false,
	);
	expect(VoiceSetupSchema.safeParse({ kind: "live" }).success).toBe(false);
	expect(VoiceSetupSchema.safeParse({ kind: "live", voice: "cedar" }).success).toBe(false);
	expect(VoiceSetupSchema.safeParse({ kind: "realtime", voice: "cinder" }).success).toBe(false);
	expect(VoiceSetupSchema.safeParse({ kind: "gemini", voice: "puck" }).success).toBe(false);
	expect(
		VoiceSetupSchema.safeParse({ kind: "gemini", model: "gemini-3.8-live", voice: "Puck" }).success,
	).toBe(false);
	expect(
		VoiceSetupSchema.safeParse({ kind: "gemini", model: "gemini-2.0-flash-exp", voice: "puck" })
			.success,
	).toBe(false);
});

it("takes a thinking level on Gemini's extended thinking alone, as Google does", () => {
	const plain = { kind: "gemini", model: "gemini-3.8-live", voice: "puck" };
	const extended = { kind: "gemini", model: "gemini-3.8-live-extended-thinking", voice: "puck" };

	expect(VoiceSetupSchema.safeParse(plain).success).toBe(true);
	expect(VoiceSetupSchema.safeParse({ ...plain, thinking: "low" }).success).toBe(false);
	expect(VoiceSetupSchema.safeParse({ ...extended, thinking: "low" }).success).toBe(true);
	expect(VoiceSetupSchema.safeParse(extended).success).toBe(false);
	expect(VoiceSetupSchema.safeParse({ ...extended, thinking: "minimal" }).success).toBe(false);
});

it("hears with Gemini's speech-to-text unless ElevenLabs Scribe v2 Realtime is picked", () => {
	expect(STT_MODELS).toEqual([
		"elevenlabs/scribe-v2-realtime",
		"google/gemini-3.5-transcribe-live",
	]);
	expect(VOICE_MODELS.stt).toBe("google/gemini-3.5-transcribe-live");
});

it("thinks with Claude Haiku, of the LLMs it may run", () => {
	expect(LLM_MODELS.slice(0, 3)).toEqual(["claude-haiku-5-5", "claude-sonnet-5-5", "gpt-6-luna"]);
	expect(LLM_MODELS).toContain("@cf/google/gemma-4-26b-a4b-it");
	expect(VOICE_MODELS.llm).toBe("claude-haiku-5-5");
});

it("speaks with Gemini 3.8 Flash TTS unless another text-to-speech model is picked", () => {
	expect(TTS_MODELS).toEqual([
		"elevenlabs/eleven-v4-turbo",
		"google/gemini-3.8-flash-tts",
		"google/gemini-3.8-flash-lite-tts",
	]);
	expect(VOICE_MODELS.tts).toBe("google/gemini-3.8-flash-tts");
});
