import { z } from "zod";

/**
 * The models a voice call runs on: speech-to-text, the Claude that answers, and text-to-speech.
 * The agent runs VOICE_MODELS by default; the price list (pricing.ts, MODELS) prices every id of
 * these, so one added here fails the typecheck until it has a price. In development a call may run
 * on another voice setup instead (VOICE_OPTIONS).
 */

/**
 * ElevenLabs' Scribe v2 Realtime, through LiveKit's ElevenLabs plugin (agents/src/main.ts): it keeps
 * the English terms a candidate mixes into Arabic, in Latin letters ("... fel Architecture").
 */
export const STT_MODELS = ["elevenlabs/scribe-v2-realtime"] as const;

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
	stt: "elevenlabs/scribe-v2-realtime",
	llm: "claude-haiku-5-5",
	tts: "elevenlabs/eleven-v4-turbo",
} as const satisfies VoiceModels;

/** OpenAI's Realtime model: one speech-to-speech model, taking turns. */
export const REALTIME_MODEL = "gpt-realtime-2.1";

/** OpenAI's Live model: full duplex, handing what its tools need to a backend model. */
export const LIVE_MODEL = "gpt-live-1";

/**
 * What a call talks through, as web dispatches it (agent.ts, the metadata's `voice`):
 *   pipeline  a model for each slot, named here: speech-to-text, the Claude, text-to-speech
 *   realtime  OpenAI's REALTIME_MODEL hears, thinks and speaks
 *   live      OpenAI's LIVE_MODEL hears, thinks and speaks
 */
export const VoiceSetupSchema = z.discriminatedUnion("kind", [
	z.strictObject({
		kind: z.literal("pipeline"),
		stt: z.enum(STT_MODELS),
		llm: z.enum(LLM_MODELS),
		tts: z.enum(TTS_MODELS),
	}),
	z.strictObject({ kind: z.literal("realtime") }),
	z.strictObject({ kind: z.literal("live") }),
]);

export type VoiceSetup = z.infer<typeof VoiceSetupSchema>;

/** A voice setup a call may run on, as development's command palette offers it. */
export type VoiceOption = { id: string; label: string; setup: VoiceSetup };

/** What every call runs on unless development's palette picks another. */
export const DEFAULT_VOICE: VoiceOption = {
	id: "pipeline-haiku",
	label: "STT (Scribe v2) - LLM (Haiku 5.5) - TTS (Eleven v4 Turbo)",
	setup: { kind: "pipeline", ...VOICE_MODELS },
};

/** Every voice setup development's palette offers; a new model in a slot is a new line here. */
export const VOICE_OPTIONS: readonly VoiceOption[] = [
	DEFAULT_VOICE,
	{
		id: "pipeline-sonnet",
		label: "STT (Scribe v2) - LLM (Sonnet 5.5) - TTS (Eleven v4 Turbo)",
		setup: { kind: "pipeline", ...VOICE_MODELS, llm: "claude-sonnet-5-5" },
	},
	{ id: "realtime", label: `OpenAI Realtime (${REALTIME_MODEL})`, setup: { kind: "realtime" } },
	{ id: "live", label: `OpenAI Live (${LIVE_MODEL})`, setup: { kind: "live" } },
];
