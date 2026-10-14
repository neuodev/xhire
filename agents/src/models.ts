/** Builds each voice model id in @xhire/common (voice.ts) into its LiveKit plugin. */
import type { llm, stt, tts } from "@livekit/agents";
import * as anthropic from "@livekit/agents-plugin-anthropic";
import * as cartesia from "@livekit/agents-plugin-cartesia";
import * as deepgram from "@livekit/agents-plugin-deepgram";
import * as elevenlabs from "@livekit/agents-plugin-elevenlabs";
import type { LlmModel, Locale, SttModel, TtsModel } from "@xhire/common";

import { config } from "@/config";

/** Builds one model for a call in the given locale. */
type Builder<T> = (locale: Locale) => T;

/** A provider key, checked only when its model is used. */
function key(value: string | undefined, name: string): string {
	if (!value) throw new Error(`${name} must be set to use this voice model`);
	return value;
}

/**
 * Deepgram's Egyptian Arabic. No Deepgram model mixes Arabic with English, so English words come
 * out in Arabic letters ("كوبرنيتس"); the call's prompt tells the LLM to read them as English.
 */
const DEEPGRAM_LANGUAGES = { ar: "ar-EG", en: "en" } as const satisfies Record<Locale, string>;

/** Silence, in ms, before Deepgram ends an utterance; its 25 ms default splits sentences. */
const DEEPGRAM_ENDPOINTING_MS = 300;

/** Speech-to-text builders, one per id. */
const STT: Record<SttModel, Builder<stt.STT>> = {
	"deepgram/nova-3": (locale) =>
		new deepgram.STT({
			apiKey: key(config.deepgramApiKey, "DEEPGRAM_API_KEY"),
			model: "nova-3",
			language: DEEPGRAM_LANGUAGES[locale],
			endpointing: DEEPGRAM_ENDPOINTING_MS,
		}),
};

/** A Claude model, e.g. `claude("claude-haiku-5-5")`. */
function claude(model: string): Builder<llm.LLM> {
	return () => new anthropic.LLM({ model, apiKey: config.anthropicApiKey });
}

/** LLM builders, one per id. */
const LLM: Record<LlmModel, Builder<llm.LLM>> = {
	"anthropic/claude-sonnet-5-5": claude("claude-sonnet-5-5"),
	"anthropic/claude-haiku-5-5": claude("claude-haiku-5-5"),
};

/** Cartesia's voices per locale (Huda, Iris), unless VOICE_TTS_VOICE picks one. */
const CARTESIA_VOICES = {
	ar: "002622d8-19d0-4567-a16a-f99c7397c062",
	en: "c894559e-d529-4d70-a6fb-3330ecf7ef6b",
} as const satisfies Record<Locale, string>;

/** Text-to-speech builders, one per id. */
const TTS: Record<TtsModel, Builder<tts.TTS>> = {
	/** ElevenLabs' default voice, unless VOICE_TTS_VOICE picks one. */
	"elevenlabs/eleven-v4-turbo": (locale) =>
		new elevenlabs.TTS({
			apiKey: key(config.elevenApiKey, "ELEVEN_API_KEY"),
			model: "eleven_v4_turbo",
			voiceId: config.voice.ttsVoice,
			language: locale,
		}),
	"cartesia/sonic-3": (locale) =>
		new cartesia.TTS({
			apiKey: key(config.cartesiaApiKey, "CARTESIA_API_KEY"),
			model: "sonic-3",
			voice: config.voice.ttsVoice ?? CARTESIA_VOICES[locale],
			language: locale,
		}),
};

/**
 * The configured models for one call. A speech model that does not stream fails here, as it
 * could not keep the call real time.
 *
 * @example
 * voiceModels("ar") // { stt: Deepgram Nova-3 (ar-EG), llm: Claude Haiku 5.5, tts: ElevenLabs v4 Turbo }
 */
export function voiceModels(locale: Locale): { stt: stt.STT; llm: llm.LLM; tts: tts.TTS } {
	const ids = config.voice;
	const models = {
		stt: STT[ids.stt](locale),
		llm: LLM[ids.llm](locale),
		tts: TTS[ids.tts](locale),
	};
	if (!models.stt.capabilities.streaming) throw new Error(`${ids.stt} does not stream`);
	if (!models.tts.capabilities.streaming) throw new Error(`${ids.tts} does not stream`);
	return models;
}
