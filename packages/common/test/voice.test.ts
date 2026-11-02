import { expect, it } from "vitest";

import {
	DEFAULT_VOICE,
	GEMINI_THINKING,
	GEMINI_VOICES,
	geminiVoiceName,
	LLM_MODELS,
	STT_MODELS,
	TTS_MODELS,
	VOICE_MODELS,
	VOICE_OPTIONS,
	VoiceSetupSchema,
} from "@/voice";

it("runs on Gemini Transcribe, Claude Sonnet and Gemini Flash TTS by default, listed first", () => {
	expect(DEFAULT_VOICE.id).toBe("pipeline-gemini-sonnet-flash-tts");
	expect(DEFAULT_VOICE.setup).toEqual({
		kind: "pipeline",
		stt: "google/gemini-3.5-transcribe-live",
		llm: "claude-sonnet-5-5",
		tts: "google/gemini-3.8-flash-tts",
	});
	expect(VOICE_OPTIONS.at(0)).toBe(DEFAULT_VOICE);
});

it("offers OpenAI Realtime in each of its voices, cedar first", () => {
	const realtime = VOICE_OPTIONS.filter(({ setup }) => setup.kind === "realtime");

	expect(realtime.at(0)?.id).toBe("realtime-cedar");
	expect(realtime).toHaveLength(10);
});

it("offers the pipeline, on our own speech-to-text, Claude and text-to-speech", () => {
	const haiku = VOICE_OPTIONS.find(({ id }) => id === "pipeline-haiku");

	expect(haiku?.setup).toEqual({
		kind: "pipeline",
		stt: "elevenlabs/scribe-v2-realtime",
		llm: "claude-haiku-5-5",
		tts: "elevenlabs/eleven-v4-turbo",
	});
});

it("offers each setup once, every one valid", () => {
	const ids = VOICE_OPTIONS.map(({ id }) => id);

	expect(new Set(ids).size).toBe(ids.length);
	expect(ids).toEqual(expect.arrayContaining(["pipeline-sonnet", "realtime-cedar", "live-cinder"]));
	for (const option of VOICE_OPTIONS)
		expect(VoiceSetupSchema.parse(option.setup)).toEqual(option.setup);
});

it("marks each voice with how it sounds, as far as anyone has listened", () => {
	/** The marker on the option with this id: "realtime-cedar" → "male". */
	const genderOf = (id: string) => VOICE_OPTIONS.find((option) => option.id === id)?.voice?.gender;

	expect(genderOf("realtime-cedar")).toBe("male");
	expect(genderOf("realtime-alloy")).toBe("male");
	expect(genderOf("realtime-ash")).toBe("male");
	expect(genderOf("realtime-ballad")).toBe("male");
	expect(genderOf("realtime-marin")).toBe("female");
	expect(genderOf("realtime-coral")).toBe("unknown");
	expect(genderOf("live-cinder")).toBe("unknown");
});

it("offers every voice on Gemini Live, with no thinking to pick", () => {
	const plain = VOICE_OPTIONS.filter(({ model }) => model === "Gemini Live (gemini-3.8-live)");
	const puck = VOICE_OPTIONS.find(({ id }) => id === "gemini-3.8-live-puck");

	expect(plain).toHaveLength(GEMINI_VOICES.length);
	expect(puck?.voice).toEqual({ name: "puck", gender: "male" });
	expect(puck?.thinking).toBeNull();
	expect(puck?.setup).toEqual({ kind: "gemini", model: "gemini-3.8-live", voice: "puck" });
});

it("offers every voice at every thinking level on Gemini Live's extended thinking", () => {
	const extended = VOICE_OPTIONS.filter(
		({ model }) => model === "Gemini Live (gemini-3.8-live-extended-thinking)",
	);
	const kore = VOICE_OPTIONS.find(({ id }) => id === "gemini-3.8-live-extended-thinking-kore-high");

	expect(extended).toHaveLength(GEMINI_VOICES.length * GEMINI_THINKING.length);
	expect(kore?.voice).toEqual({ name: "kore", gender: "female" });
	expect(kore?.thinking).toBe("high");
	expect(kore?.setup).toEqual({
		kind: "gemini",
		model: "gemini-3.8-live-extended-thinking",
		voice: "kore",
		thinking: "high",
	});
});

it("lists each Gemini Live model's default first: puck, thinking least", () => {
	const first = (model: string) => VOICE_OPTIONS.find((option) => option.model === model);

	expect(first("Gemini Live (gemini-3.8-live)")?.id).toBe("gemini-3.8-live-puck");
	expect(first("Gemini Live (gemini-3.8-live-extended-thinking)")?.id).toBe(
		"gemini-3.8-live-extended-thinking-puck-low",
	);
});

it("spells a Gemini voice as Google does", () => {
	expect(geminiVoiceName("puck")).toBe("Puck");
	expect(geminiVoiceName("zubenelgenubi")).toBe("Zubenelgenubi");
});

it("offers no voice to pick on the pipeline", () => {
	const pipeline = VOICE_OPTIONS.filter(({ setup }) => setup.kind === "pipeline");

	expect(pipeline).toHaveLength(12);
	expect(pipeline.every(({ voice }) => voice === null)).toBe(true);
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

it("offers Gemini's speech-to-text with each Claude, the other two slots as usual", () => {
	const setupOf = (id: string) => VOICE_OPTIONS.find((option) => option.id === id)?.setup;

	expect(setupOf("pipeline-gemini-haiku")).toEqual({
		kind: "pipeline",
		stt: "google/gemini-3.5-transcribe-live",
		llm: "claude-haiku-5-5",
		tts: "elevenlabs/eleven-v4-turbo",
	});
	expect(setupOf("pipeline-gemini-sonnet")).toEqual({
		kind: "pipeline",
		stt: "google/gemini-3.5-transcribe-live",
		llm: "claude-sonnet-5-5",
		tts: "elevenlabs/eleven-v4-turbo",
	});
});

it("thinks with Claude Sonnet, of the Claude models it may run", () => {
	expect(LLM_MODELS).toEqual(["claude-haiku-5-5", "claude-sonnet-5-5"]);
	expect(VOICE_MODELS.llm).toBe("claude-sonnet-5-5");
});

it("speaks with Gemini 3.8 Flash TTS unless another text-to-speech model is picked", () => {
	expect(TTS_MODELS).toEqual([
		"elevenlabs/eleven-v4-turbo",
		"google/gemini-3.8-flash-tts",
		"google/gemini-3.8-flash-lite-tts",
	]);
	expect(VOICE_MODELS.tts).toBe("google/gemini-3.8-flash-tts");
});

it("offers Gemini's text-to-speech with every pair of the other two slots", () => {
	const option = (id: string) => VOICE_OPTIONS.find((candidate) => candidate.id === id);

	expect(option("pipeline-haiku-flash-tts")).toMatchObject({
		model: "STT (Scribe v2) - LLM (Haiku 5.5) - TTS (Gemini 3.8 Flash TTS)",
		setup: {
			kind: "pipeline",
			stt: "elevenlabs/scribe-v2-realtime",
			llm: "claude-haiku-5-5",
			tts: "google/gemini-3.8-flash-tts",
		},
	});
	expect(option("pipeline-gemini-sonnet-flash-lite-tts")).toMatchObject({
		model: "STT (Gemini 3.5 Transcribe) - LLM (Sonnet 5.5) - TTS (Gemini 3.8 Flash-Lite TTS)",
		setup: {
			kind: "pipeline",
			stt: "google/gemini-3.5-transcribe-live",
			llm: "claude-sonnet-5-5",
			tts: "google/gemini-3.8-flash-lite-tts",
		},
	});
});
