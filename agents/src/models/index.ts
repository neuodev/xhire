/** The models the agents run on: Claude for every task, and a voice call's speech models. */
import { Agent } from "node:https";
import Anthropic from "@anthropic-ai/sdk";
import type { llm } from "@livekit/agents";
import * as anthropic from "@livekit/agents-plugin-anthropic";
import * as elevenlabs from "@livekit/agents-plugin-elevenlabs";
import type { Locale } from "@xhire/common";

import { config } from "@/config";
import * as speechmatics from "@/models/speechmatics";

/** Retries of a Claude request that fails before its reply starts, e.g. a connection timeout. */
const CLAUDE_RETRIES = 2;

/**
 * The process's Claude client, keeping its connection open between turns: the SDK's default
 * closes it after 4 s idle, and reopening it delays each reply and often times out.
 */
const claudeClient = new Anthropic({
	apiKey: config.anthropicApiKey,
	httpAgent: new Agent({ keepAlive: true }),
	maxRetries: CLAUDE_RETRIES,
});

/** A Claude model, e.g. `claude("claude-haiku-5-5")`. */
export function claude(model: string): llm.LLM {
	return new anthropic.LLM({ model, client: claudeClient });
}

/**
 * A voice call's models. Speechmatics keeps English terms in Latin letters within Arabic speech;
 * ElevenLabs times every word, keeping the captions in step with the voice (v4 through patches/).
 *
 * @example
 * voiceModels("ar") // { stt: Speechmatics Enhanced (ar_en), llm: Claude Haiku 5.5, tts: ElevenLabs v4 Turbo }
 */
export function voiceModels(locale: Locale) {
	return {
		stt: new speechmatics.STT({
			apiKey: config.speechmaticsApiKey,
			locale,
		}),
		llm: claude(config.voice.llm),
		tts: new elevenlabs.TTS({
			apiKey: config.elevenApiKey,
			model: "eleven_v4_turbo",
			voiceId: config.voice.ttsVoice,
			language: locale,
		}),
	};
}
