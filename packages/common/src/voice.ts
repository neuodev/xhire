import { z } from "zod";

/**
 * The models a voice call runs on: speech-to-text, the Claude that answers, and text-to-speech, or
 * one OpenAI model doing all three. A call runs on DEFAULT_VOICE; the price list (pricing.ts, MODELS)
 * prices every id of the three slots, so one added here fails the typecheck until it has a price. In
 * development a call may run on another voice setup instead (VOICE_OPTIONS).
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

/** The pipeline's usual models, which our cost estimates assume; change the LLM here to switch it. */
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
 * The voices REALTIME_MODEL speaks in, as the palette lists them; REALTIME_GENDERS says how each
 * sounds.
 */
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

/** How a voice sounds, as the palette marks it: "unknown" until someone has listened to it. */
export type VoiceGender = "male" | "female" | "unknown";

/**
 * How each of REALTIME_MODEL's voices sounds. OpenAI publishes no voice's gender, so these are by
 * ear; a voice added above fails the typecheck until it has a line here.
 */
const REALTIME_GENDERS: Record<(typeof REALTIME_VOICES)[number], VoiceGender> = {
	cedar: "male",
	alloy: "male",
	ash: "male",
	ballad: "male",
	marin: "female",
	coral: "unknown",
	echo: "unknown",
	sage: "unknown",
	shimmer: "unknown",
	verse: "unknown",
};

/** How each of LIVE_MODEL's voices sounds, by ear as above; none has been listened to yet. */
const LIVE_GENDERS: Record<(typeof LIVE_VOICES)[number], VoiceGender> = {
	cinder: "unknown",
	stone: "unknown",
	beacon: "unknown",
	aster: "unknown",
	marin: "unknown",
	vesper: "unknown",
};

/**
 * What a call talks through, as web dispatches it (agent.ts, the metadata's `voice`):
 *   pipeline  a model for each slot, named here: speech-to-text, the Claude, text-to-speech
 *   realtime  OpenAI's REALTIME_MODEL hears, thinks and speaks, in the voice named here
 *   live      OpenAI's LIVE_MODEL hears, thinks and speaks, in the voice named here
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
]);

/** What a call talks through, once parsed. */
export type VoiceSetup = z.infer<typeof VoiceSetupSchema>;

/** A voice setup a call may run on, as development's command palette offers it. */
export type VoiceOption = {
	/** What the browser stores to remember the pick: "realtime-cedar". */
	id: string;
	/** What the palette lists first: "OpenAI Realtime (gpt-realtime-2.1)". */
	model: string;
	/** What the palette lists under the model; null for a model with no voices to pick from. */
	voice: { name: string; gender: VoiceGender } | null;
	/** What web dispatches to the agent for this option. */
	setup: VoiceSetup;
};

/** REALTIME_MODEL speaking in one of its voices, as the palette offers it. */
function realtimeOption(voice: (typeof REALTIME_VOICES)[number]): VoiceOption {
	return {
		id: `realtime-${voice}`,
		model: `OpenAI Realtime (${REALTIME_MODEL})`,
		voice: { name: voice, gender: REALTIME_GENDERS[voice] },
		setup: { kind: "realtime", voice },
	};
}

/** The voice a call speaks in unless development's palette picks another. */
const DEFAULT_REALTIME_VOICE = "cedar";

/** What every call runs on unless development's palette picks another. */
export const DEFAULT_VOICE: VoiceOption = realtimeOption(DEFAULT_REALTIME_VOICE);

/**
 * Every voice setup development's palette offers, the default's model first: a new model in a slot
 * is a new line here, and a new voice a new name in its list.
 */
export const VOICE_OPTIONS: readonly VoiceOption[] = [
	DEFAULT_VOICE,
	...REALTIME_VOICES.filter((voice) => voice !== DEFAULT_REALTIME_VOICE).map(realtimeOption),
	{
		id: "pipeline-haiku",
		model: "STT (Scribe v2) - LLM (Haiku 5.5) - TTS (Eleven v4 Turbo)",
		voice: null,
		setup: { kind: "pipeline", ...VOICE_MODELS },
	},
	{
		id: "pipeline-sonnet",
		model: "STT (Scribe v2) - LLM (Sonnet 5.5) - TTS (Eleven v4 Turbo)",
		voice: null,
		setup: { kind: "pipeline", ...VOICE_MODELS, llm: "claude-sonnet-5-5" },
	},
	...LIVE_VOICES.map((voice) => ({
		id: `live-${voice}`,
		model: `OpenAI Live (${LIVE_MODEL})`,
		voice: { name: voice, gender: LIVE_GENDERS[voice] },
		setup: { kind: "live", voice } as const,
	})),
];
