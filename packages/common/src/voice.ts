import { z } from "zod";

/**
 * The models a voice call runs on: speech-to-text, the LLM that answers, and text-to-speech, or
 * one OpenAI or Gemini model doing all three. A call runs on DEFAULT_SETUP; the price list
 * (pricing.ts, MODELS) prices every id of the three slots, so one added here fails the typecheck
 * until it has a price. In development a call may run on any other setup (VoiceSetupSchema), as
 * web's voice dialog picks it.
 */

/**
 * ElevenLabs' Scribe v2 Realtime, through LiveKit's ElevenLabs plugin (agents/src/main.ts): it keeps
 * the English terms a candidate mixes into Arabic, in Latin letters ("... fel Architecture"). Google's
 * Gemini 3.5 Transcribe, through our own adapter (agents/src/transcribe.ts): its partial transcripts
 * come about every 0.5 s, and it keeps those terms, at times in Arabic letters.
 */
export const STT_MODELS = [
	"elevenlabs/scribe-v2-realtime",
	"google/gemini-3.5-transcribe-live",
] as const;

/** A speech-to-text model id. */
export type SttModel = (typeof STT_MODELS)[number];

/**
 * The pipeline's LLMs. Haiku answers sooner; Sonnet writes better. OpenAI's gpt-6-luna is Haiku's
 * price, through LiveKit's OpenAI plugin (agents/src/main.ts), on trial for its Arabic. The open-weight
 * ones run on Workers AI, called through our AI Gateway on its prepaid credits, by their Workers AI
 * ids, on trial too: none has published results in Egyptian Arabic.
 */
export const LLM_MODELS = [
	"claude-haiku-5-5",
	"claude-sonnet-5-5",
	"gpt-6-luna",
	"@cf/google/gemma-4-26b-a4b-it",
	"@cf/qwen/qwen3.8-27b",
	"@cf/openai/gpt-oss-120b",
	"@cf/openai/gpt-oss-20b",
	"@cf/meta/llama-4-scout-17b-16e-instruct",
	"@cf/moonshotai/kimi-k2.6",
	"@cf/moonshotai/kimi-k2.7-code",
	"@cf/nvidia/nemotron-3-120b-a12b",
] as const;

/** A pipeline LLM's model id. */
export type LlmModel = (typeof LLM_MODELS)[number];

/**
 * ElevenLabs v4 Turbo, which times every word to keep captions in step with the voice. Google's
 * Gemini 3.8 Flash TTS and Flash-Lite TTS, through LiveKit's Google plugin (agents/src/speech.ts),
 * with Egyptian Arabic.
 */
export const TTS_MODELS = [
	"elevenlabs/eleven-v4-turbo",
	"google/gemini-3.8-flash-tts",
	"google/gemini-3.8-flash-lite-tts",
] as const;

/** A text-to-speech model id. */
export type TtsModel = (typeof TTS_MODELS)[number];

/** One model per slot. */
export type VoiceModels = { stt: SttModel; llm: LlmModel; tts: TtsModel };

/**
 * The pipeline's usual models: what every call runs on (DEFAULT_SETUP), and what our cost estimates
 * assume; change a slot here to switch it.
 */
export const VOICE_MODELS = {
	stt: "google/gemini-3.5-transcribe-live",
	llm: "claude-haiku-5-5",
	tts: "google/gemini-3.8-flash-tts",
} as const satisfies VoiceModels;

/** OpenAI's Realtime model: one speech-to-speech model, taking turns. */
export const REALTIME_MODEL = "gpt-realtime-2.1";

/** OpenAI's Live model: full duplex, handing what its tools need to a backend model. */
export const LIVE_MODEL = "gpt-live-1";

/**
 * Google's stable Live model, on the Gemini API: one speech-to-speech model. Its older ones are left
 * out: 3.1 is legacy, and 2.5 is open only to those who already used it
 * (ai.google.dev/gemini-api/docs/models, checked 2026-11-01).
 */
export const GEMINI_MODEL = "gemini-3.8-live";

/**
 * GEMINI_MODEL thinking in the background as it talks, for as long as GEMINI_THINKING says. Google is
 * strict about it either way: this model refuses a session without a level, the other one with one.
 */
export const GEMINI_THINKING_MODEL = "gemini-3.8-live-extended-thinking";

/** How much GEMINI_THINKING_MODEL thinks, the least first; it has no "minimal", unlike Google's others. */
export const GEMINI_THINKING = ["low", "medium", "high"] as const;

/** A thinking level of GEMINI_THINKING_MODEL. */
export type GeminiThinking = (typeof GEMINI_THINKING)[number];

/** The voices both Gemini Live models speak in, in lower case as our enums are (geminiVoiceName). */
export const GEMINI_VOICES = [
	"achernar",
	"achird",
	"algenib",
	"algieba",
	"alnilam",
	"aoede",
	"autonoe",
	"callirrhoe",
	"charon",
	"despina",
	"enceladus",
	"erinome",
	"fenrir",
	"gacrux",
	"iapetus",
	"kore",
	"laomedeia",
	"leda",
	"orus",
	"pulcherrima",
	"puck",
	"rasalgethi",
	"sadachbia",
	"sadaltager",
	"schedar",
	"sulafat",
	"umbriel",
	"vindemiatrix",
	"zephyr",
	"zubenelgenubi",
] as const;

/** A voice of the Gemini Live models. */
export type GeminiVoice = (typeof GEMINI_VOICES)[number];

/** A voice as Google spells it, which the Gemini API takes: "puck" → "Puck". */
export function geminiVoiceName(voice: GeminiVoice): string {
	return `${voice.charAt(0).toUpperCase()}${voice.slice(1)}`;
}

/** The voices REALTIME_MODEL speaks in, the one it starts on first. */
export const REALTIME_VOICES = [
	"cedar",
	"alloy",
	"ash",
	"ballad",
	"marin",
	"coral",
	"echo",
	"sage",
	"shimmer",
	"verse",
] as const;

/** The voices LIVE_MODEL speaks in, as LiveKit's plugin names them. */
export const LIVE_VOICES = ["cinder", "stone", "beacon", "aster", "marin", "vesper"] as const;

/**
 * What a call talks through, as web dispatches it (agent.ts, the metadata's `voice`):
 *   pipeline  a model for each slot, named here: speech-to-text, the LLM, text-to-speech
 *   realtime  OpenAI's REALTIME_MODEL hears, thinks and speaks, in the voice named here
 *   live      OpenAI's LIVE_MODEL hears, thinks and speaks, in the voice named here
 *   gemini    the Gemini Live model named here hears, thinks and speaks, in the voice named here,
 *             GEMINI_THINKING_MODEL also for as long as named here, and only that one
 */
export const VoiceSetupSchema = z.discriminatedUnion("kind", [
	z.strictObject({
		kind: z.literal("pipeline"),
		stt: z.enum(STT_MODELS),
		llm: z.enum(LLM_MODELS),
		tts: z.enum(TTS_MODELS),
	}),
	z.strictObject({ kind: z.literal("realtime"), voice: z.enum(REALTIME_VOICES) }),
	z.strictObject({ kind: z.literal("live"), voice: z.enum(LIVE_VOICES) }),
	z.discriminatedUnion("model", [
		z.strictObject({
			kind: z.literal("gemini"),
			model: z.literal(GEMINI_MODEL),
			voice: z.enum(GEMINI_VOICES),
		}),
		z.strictObject({
			kind: z.literal("gemini"),
			model: z.literal(GEMINI_THINKING_MODEL),
			voice: z.enum(GEMINI_VOICES),
			thinking: z.enum(GEMINI_THINKING),
		}),
	]),
]);

/** What a call talks through, once parsed. */
export type VoiceSetup = z.infer<typeof VoiceSetupSchema>;

/**
 * What every call runs on unless development picks another (web's voice dialog): the pipeline's
 * usual models.
 */
export const DEFAULT_SETUP: VoiceSetup = { kind: "pipeline", ...VOICE_MODELS };
