import { z } from "zod";

/**
 * The models a voice call runs on: speech-to-text, the Claude that answers, and text-to-speech, or
 * one OpenAI or Gemini model doing all three. A call runs on DEFAULT_VOICE; the price list
 * (pricing.ts, MODELS) prices every id of the three slots, so one added here fails the typecheck
 * until it has a price. In development a call may run on another voice setup instead (VOICE_OPTIONS).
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

/** Haiku answers sooner; Sonnet writes better. */
export const LLM_MODELS = ["claude-haiku-5-5", "claude-sonnet-5-5"] as const;

/** A Claude model id. */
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

/**
 * How a voice sounds, as the palette marks it: "unknown" until its maker says or someone has
 * listened to it.
 */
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
 * How each Gemini Live voice sounds, as Google publishes it for the same 30 voices under
 * Chirp 3: HD (docs.cloud.google.com/text-to-speech/docs/chirp3-hd, checked 2026-11-01); a voice
 * added above fails the typecheck until it has a line here.
 */
const GEMINI_GENDERS: Record<GeminiVoice, VoiceGender> = {
	achernar: "female",
	achird: "male",
	algenib: "male",
	algieba: "male",
	alnilam: "male",
	aoede: "female",
	autonoe: "female",
	callirrhoe: "female",
	charon: "male",
	despina: "female",
	enceladus: "male",
	erinome: "female",
	fenrir: "male",
	gacrux: "female",
	iapetus: "male",
	kore: "female",
	laomedeia: "female",
	leda: "female",
	orus: "male",
	pulcherrima: "female",
	puck: "male",
	rasalgethi: "male",
	sadachbia: "male",
	sadaltager: "male",
	schedar: "male",
	sulafat: "female",
	umbriel: "male",
	vindemiatrix: "female",
	zephyr: "female",
	zubenelgenubi: "male",
};

/**
 * What a call talks through, as web dispatches it (agent.ts, the metadata's `voice`):
 *   pipeline  a model for each slot, named here: speech-to-text, the Claude, text-to-speech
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

/** A voice setup a call may run on, as development's command palette offers it. */
export type VoiceOption = {
	/** What the browser stores to remember the pick: "realtime-cedar". */
	id: string;
	/** What the palette lists first: "OpenAI Realtime (gpt-realtime-2.1)". */
	model: string;
	/** What the palette lists under the model; null for a model with no voices to pick from. */
	voice: { name: string; gender: VoiceGender } | null;
	/** How much it thinks, as the palette lets it be picked; null for a model with no such choice. */
	thinking: GeminiThinking | null;
	/** What web dispatches to the agent for this option. */
	setup: VoiceSetup;
};

/** REALTIME_MODEL speaking in one of its voices, as the palette offers it. */
function realtimeOption(voice: (typeof REALTIME_VOICES)[number]): VoiceOption {
	return {
		id: `realtime-${voice}`,
		model: `OpenAI Realtime (${REALTIME_MODEL})`,
		voice: { name: voice, gender: REALTIME_GENDERS[voice] },
		thinking: null,
		setup: { kind: "realtime", voice },
	};
}

/** GEMINI_MODEL speaking in one of its voices, as the palette offers it. */
function geminiOption(voice: GeminiVoice): VoiceOption {
	return {
		id: `${GEMINI_MODEL}-${voice}`,
		model: `Gemini Live (${GEMINI_MODEL})`,
		voice: { name: voice, gender: GEMINI_GENDERS[voice] },
		thinking: null,
		setup: { kind: "gemini", model: GEMINI_MODEL, voice },
	};
}

/** GEMINI_THINKING_MODEL in one of its voices, thinking this much, as the palette offers it. */
function geminiThinkingOption(voice: GeminiVoice, thinking: GeminiThinking): VoiceOption {
	return {
		id: `${GEMINI_THINKING_MODEL}-${voice}-${thinking}`,
		model: `Gemini Live (${GEMINI_THINKING_MODEL})`,
		voice: { name: voice, gender: GEMINI_GENDERS[voice] },
		thinking,
		setup: { kind: "gemini", model: GEMINI_THINKING_MODEL, voice, thinking },
	};
}

/** The voice a Gemini Live model starts on: LiveKit's own default, and male. */
const DEFAULT_GEMINI_VOICE: GeminiVoice = "puck";

/** The Gemini Live voices as the palette lists them, the default first. */
const LISTED_GEMINI_VOICES: readonly GeminiVoice[] = [
	DEFAULT_GEMINI_VOICE,
	...GEMINI_VOICES.filter((voice) => voice !== DEFAULT_GEMINI_VOICE),
];

/** The voice a call speaks in unless development's palette picks another. */
const DEFAULT_REALTIME_VOICE = "cedar";

/** What every call runs on unless development's palette picks another. */
export const DEFAULT_VOICE: VoiceOption = realtimeOption(DEFAULT_REALTIME_VOICE);

/** A pipeline slot's model as an option shows it: its part of the id, and its name. */
type SlotLabel = { id: string; name: string };

/** Each speech-to-text model as an option shows it; the usual one adds nothing to the id. */
const STT_LABELS: Record<SttModel, SlotLabel> = {
	"elevenlabs/scribe-v2-realtime": { id: "", name: "Scribe v2" },
	"google/gemini-3.5-transcribe-live": { id: "gemini-", name: "Gemini 3.5 Transcribe" },
};

/** Each Claude as an option shows it. */
const LLM_LABELS: Record<LlmModel, SlotLabel> = {
	"claude-haiku-5-5": { id: "haiku", name: "Haiku 5.5" },
	"claude-sonnet-5-5": { id: "sonnet", name: "Sonnet 5.5" },
};

/** Each text-to-speech model as an option shows it; the usual one adds nothing to the id. */
const TTS_LABELS: Record<TtsModel, SlotLabel> = {
	"elevenlabs/eleven-v4-turbo": { id: "", name: "Eleven v4 Turbo" },
	"google/gemini-3.8-flash-tts": { id: "-flash-tts", name: "Gemini 3.8 Flash TTS" },
	"google/gemini-3.8-flash-lite-tts": { id: "-flash-lite-tts", name: "Gemini 3.8 Flash-Lite TTS" },
};

/**
 * A model for each slot, as the palette offers it:
 *   Scribe, Sonnet, Eleven              → "pipeline-sonnet"
 *   Gemini Transcribe, Haiku, Flash TTS → "pipeline-gemini-haiku-flash-tts"
 */
function pipelineOption(models: VoiceModels): VoiceOption {
	const stt = STT_LABELS[models.stt];
	const llm = LLM_LABELS[models.llm];
	const tts = TTS_LABELS[models.tts];
	return {
		id: `pipeline-${stt.id}${llm.id}${tts.id}`,
		model: `STT (${stt.name}) - LLM (${llm.name}) - TTS (${tts.name})`,
		voice: null,
		thinking: null,
		setup: { kind: "pipeline", ...models },
	};
}

/** Every pipeline the slots' models make, ElevenLabs' voice first: 3 voices × 2 ears × 2 Claudes. */
const PIPELINE_OPTIONS: readonly VoiceOption[] = TTS_MODELS.flatMap((tts) =>
	STT_MODELS.flatMap((stt) => LLM_MODELS.map((llm) => pipelineOption({ stt, llm, tts }))),
);

/**
 * Every voice setup development's palette offers, the default's model first: a new model in a slot
 * is a new name in its list and its label, and a new voice a new name in its list.
 */
export const VOICE_OPTIONS: readonly VoiceOption[] = [
	DEFAULT_VOICE,
	...REALTIME_VOICES.filter((voice) => voice !== DEFAULT_REALTIME_VOICE).map(realtimeOption),
	...PIPELINE_OPTIONS,
	...LIVE_VOICES.map((voice) => ({
		id: `live-${voice}`,
		model: `OpenAI Live (${LIVE_MODEL})`,
		voice: { name: voice, gender: LIVE_GENDERS[voice] },
		thinking: null,
		setup: { kind: "live", voice } as const,
	})),
	...LISTED_GEMINI_VOICES.map(geminiOption),
	...LISTED_GEMINI_VOICES.flatMap((voice) =>
		GEMINI_THINKING.map((thinking) => geminiThinkingOption(voice, thinking)),
	),
];
