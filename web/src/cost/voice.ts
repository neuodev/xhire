/**
 * The models a voice call runs on, one per slot: speech-to-text, the Claude that answers, and
 * text-to-speech. Each list holds only what the agent can run (agents/src/models/index.ts), so
 * keep them in step with it. rates.ts prices every id here, so an id added without a price
 * fails the typecheck. The simulator at /dev/pricing offers each list as a row of choices.
 */

/** Speechmatics' Enhanced model, in Arabic with English terms (agents/src/models/speechmatics.ts). */
export const STT_MODELS = ["speechmatics/enhanced"] as const;

/** A speech-to-text model id. */
export type SttModel = (typeof STT_MODELS)[number];

/** The agent's `VOICE_LLM_MODEL` choices (agents/src/config.ts): Haiku answers sooner; Sonnet writes better. */
export const LLM_MODELS = ["claude-haiku-5-5", "claude-sonnet-5-5"] as const;

/** The live Claude's model, as named in rates.ts. */
export type LlmModel = (typeof LLM_MODELS)[number];

/** ElevenLabs v4 Turbo: it times every word, which keeps the captions in step with the voice. */
export const TTS_MODELS = ["elevenlabs/eleven-v4-turbo"] as const;

/** A text-to-speech model id. */
export type TtsModel = (typeof TTS_MODELS)[number];

/** One model per slot. */
export type VoiceModels = { stt: SttModel; llm: LlmModel; tts: TtsModel };

/** What the agent runs on unless `VOICE_LLM_MODEL` picks Sonnet. */
export const VOICE_MODELS = {
	stt: "speechmatics/enhanced",
	llm: "claude-haiku-5-5",
	tts: "elevenlabs/eleven-v4-turbo",
} as const satisfies VoiceModels;
