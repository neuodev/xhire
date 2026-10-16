/**
 * The models a voice call runs on: speech-to-text, the Claude that answers, and text-to-speech.
 * The agent runs VOICE_MODELS' LLM; web/src/cost prices every id, so one added here fails the
 * web typecheck until it has a price.
 */

/** Speechmatics' Enhanced model, run by agents/src/models/speechmatics.ts. */
export const STT_MODELS = ["speechmatics/enhanced"] as const;

/** A speech-to-text model id. */
export type SttModel = (typeof STT_MODELS)[number];

/** Haiku answers sooner; Sonnet writes better. */
export const LLM_MODELS = ["claude-haiku-5-5", "claude-sonnet-5-5"] as const;

/** A Claude model id. */
export type LlmModel = (typeof LLM_MODELS)[number];

/** ElevenLabs v4 Turbo, which times every word to keep captions in step with the voice. */
export const TTS_MODELS = ["elevenlabs/eleven-v4-turbo"] as const;

/** A text-to-speech model id. */
export type TtsModel = (typeof TTS_MODELS)[number];

/** One model per slot. */
export type VoiceModels = { stt: SttModel; llm: LlmModel; tts: TtsModel };

/** What the agent runs; change the LLM here to switch it. */
export const VOICE_MODELS = {
	stt: "speechmatics/enhanced",
	llm: "claude-haiku-5-5",
	tts: "elevenlabs/eleven-v4-turbo",
} as const satisfies VoiceModels;
