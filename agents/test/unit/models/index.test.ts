import { Agent } from "node:https";
import type Anthropic from "@anthropic-ai/sdk";
import { STT, type STTOptions } from "@livekit/agents-plugin-elevenlabs";
import { VOICE_MODELS } from "@xhire/common";
import { beforeEach, expect, it, vi } from "vitest";

import { voiceModels } from "@/models";

/** Every Claude client made, and every speech-to-text's options, in order. */
const made = vi.hoisted(() => ({ clients: [] as Anthropic[], stt: [] as Partial<STTOptions>[] }));

/** Anthropic's SDK as it is, its client counted as it is made. */
vi.mock("@anthropic-ai/sdk", async (importOriginal) => {
	const sdk = await importOriginal<typeof import("@anthropic-ai/sdk")>();
	class Counted extends sdk.default {
		constructor(...options: ConstructorParameters<typeof sdk.default>) {
			super(...options);
			made.clients.push(this);
		}
	}
	return { ...sdk, default: Counted };
});

/** LiveKit's ElevenLabs plugin as it is, the options of its speech-to-text kept as it is made. */
vi.mock("@livekit/agents-plugin-elevenlabs", async (importOriginal) => {
	const plugin = await importOriginal<typeof import("@livekit/agents-plugin-elevenlabs")>();
	class Kept extends plugin.STT {
		constructor(options: Partial<STTOptions> = {}) {
			super(options);
			made.stt.push(options);
		}
	}
	return { ...plugin, STT: Kept };
});

/**
 * The keys, read once at the first call and kept for the file's other tests: the module is
 * imported once, since a fresh import would load the plugin unwrapped.
 */
beforeEach(() => {
	made.stt.length = 0;
	vi.stubEnv("ANTHROPIC_API_KEY", "claude-key");
	vi.stubEnv("ELEVEN_API_KEY", "eleven-key");
});

it("hears and speaks with ElevenLabs, and thinks with Claude", () => {
	const models = voiceModels("ar");
	expect(models.stt).toBeInstanceOf(STT);
	expect(models.stt.model).toBe("scribe_v2_realtime");
	expect(models.llm.model).toBe(VOICE_MODELS.llm);
	expect(models.tts.model).toBe("eleven_v4_turbo");
});

it("hears Arabic with the English terms mixed in, each utterance committed after 0.5 s of quiet", () => {
	voiceModels("ar");
	expect(made.stt).toEqual([
		{
			apiKey: "eleven-key",
			model: "scribe_v2_realtime",
			languageCode: "ar",
			secondaryLanguages: ["en"],
			serverVad: { vadSilenceThresholdSecs: 0.5 },
		},
	]);
});

it("hears English as English", () => {
	voiceModels("en");
	expect(made.stt).toEqual([
		{
			apiKey: "eleven-key",
			model: "scribe_v2_realtime",
			languageCode: "en",
			serverVad: { vadSilenceThresholdSecs: 0.5 },
		},
	]);
});

it("keeps one Claude client for every call, its connection open between turns", () => {
	voiceModels("ar");
	voiceModels("en");
	expect(made.clients).toHaveLength(1);
	const [client] = made.clients;
	expect(client?.apiKey).toBe("claude-key");
	expect(client?.maxRetries).toBe(2);
	expect(client?.httpAgent).toBeInstanceOf(Agent);
});
