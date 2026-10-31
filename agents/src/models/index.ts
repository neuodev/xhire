/** The models the agents run on: Claude for every task, and a voice call's speech models. */
import { Agent } from "node:https";
import Anthropic from "@anthropic-ai/sdk";
import type { llm } from "@livekit/agents";
import * as anthropic from "@livekit/agents-plugin-anthropic";
import * as elevenlabs from "@livekit/agents-plugin-elevenlabs";
import { type Locale, once, VOICE_MODELS } from "@xhire/common";

import { config } from "@/config";

/** Retries of a Claude request that fails before its reply starts, e.g. a connection timeout. */
const CLAUDE_RETRIES = 2;

/**
 * Seconds of silence after which ElevenLabs commits what it heard as a final transcript. LiveKit's
 * agent session never flushes speech-to-text itself; it ends a turn on its own voice detection
 * and turn detector, from the final transcripts it has, so ElevenLabs must commit each utterance
 * by itself, before the 0.55 s Silero waits.
 */
const PAUSE_S = 0.5;

/**
 * The language a call is heard in, and the ones its speakers mix in: Arabic calls keep English
 * terms in Latin letters ("المشكلة كانت في الـ Architecture"); English calls are English.
 */
const LANGUAGES: Record<Locale, { languageCode: string; secondaryLanguages?: string[] }> = {
	ar: { languageCode: "ar", secondaryLanguages: ["en"] },
	en: { languageCode: "en" },
};

/**
 * The process's Claude client, made at the first call, keeping its connection open between
 * turns: the SDK's default closes it after 4 s idle, and reopening it delays each reply and often
 * times out.
 */
const claudeClient = once(
	() =>
		new Anthropic({
			apiKey: config.anthropic().apiKey,
			httpAgent: new Agent({ keepAlive: true }),
			maxRetries: CLAUDE_RETRIES,
		}),
);

/** A Claude model, e.g. `claude("claude-haiku-5-5")`. */
function claude(model: string): llm.LLM {
	return new anthropic.LLM({ model, client: claudeClient() });
}

/**
 * A voice call's models, all but Claude from ElevenLabs. Scribe v2 Realtime keeps the English
 * terms a candidate mixes into Arabic; v4 Turbo times every word, keeping the captions in step
 * with the voice (v4 through patches/).
 *
 * @example
 * voiceModels("ar") // { stt: Scribe v2 Realtime (ar, en), llm: Claude Haiku 5.5, tts: ElevenLabs v4 Turbo }
 */
export function voiceModels(locale: Locale) {
	const apiKey = config.eleven().apiKey;
	return {
		stt: new elevenlabs.STT({
			apiKey,
			model: "scribe_v2_realtime",
			...LANGUAGES[locale],
			serverVad: { vadSilenceThresholdSecs: PAUSE_S },
		}),
		llm: claude(VOICE_MODELS.llm),
		tts: new elevenlabs.TTS({ apiKey, model: "eleven_v4_turbo", language: locale }),
	};
}
