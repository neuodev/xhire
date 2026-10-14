/**
 * The models a voice call runs on: speech-to-text, the LLM, and text-to-speech. Ids are
 * `provider/model`, e.g. `deepgram/nova-3`.
 *
 * - Switch: change VOICE_MODELS, or set VOICE_STT_MODEL, VOICE_LLM_MODEL or VOICE_TTS_MODEL in
 *   agents/.env.
 * - Add a model: its id here and its builder in agents/src/models.ts.
 */

/** Each also detects the end of the candidate's turn; LiveKit's turn detector has no Arabic. */
export const STT_MODELS = ["deepgram/nova-3"] as const;

/** A speech-to-text model id. */
export type SttModel = (typeof STT_MODELS)[number];

/** Sonnet writes better; Haiku answers sooner. */
export const LLM_MODELS = ["anthropic/claude-sonnet-5-5", "anthropic/claude-haiku-5-5"] as const;

/** An LLM id. */
export type LlmModel = (typeof LLM_MODELS)[number];

/**
 * Streaming only, so the agent speaks while it still writes the reply. ElevenLabs times every
 * audio chunk, which keeps the captions in step with the voice.
 */
export const TTS_MODELS = ["elevenlabs/eleven-v4-turbo", "cartesia/sonic-3"] as const;

/** A text-to-speech model id. */
export type TtsModel = (typeof TTS_MODELS)[number];

/** One model per slot. */
export type VoiceModels = { stt: SttModel; llm: LlmModel; tts: TtsModel };

/** The default per slot. */
export const VOICE_MODELS = {
	stt: "deepgram/nova-3",
	llm: "anthropic/claude-haiku-5-5",
	tts: "elevenlabs/eleven-v4-turbo",
} as const satisfies VoiceModels;
