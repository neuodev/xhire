import { Agent } from "node:https";
import type Anthropic from "@anthropic-ai/sdk";
import { VOICE_MODELS } from "@xhire/common";
import { beforeEach, expect, it, vi } from "vitest";

/** Every Claude client made, in order, so a test sees how many there were and how. */
const clients = vi.hoisted((): Anthropic[] => []);

/** Anthropic's SDK as it is, its client counted as it is made. */
vi.mock("@anthropic-ai/sdk", async (importOriginal) => {
	const sdk = await importOriginal<typeof import("@anthropic-ai/sdk")>();
	class Counted extends sdk.default {
		constructor(...options: ConstructorParameters<typeof sdk.default>) {
			super(...options);
			clients.push(this);
		}
	}
	return { ...sdk, default: Counted };
});

/** models/index.ts imported anew, with the speech-to-text class of the same import. */
async function freshModels() {
	vi.resetModules();
	const [models, speechmatics] = await Promise.all([
		import("@/models"),
		import("@/models/speechmatics"),
	]);
	return { voiceModels: models.voiceModels, STT: speechmatics.STT };
}

beforeEach(() => {
	clients.length = 0;
	vi.stubEnv("ANTHROPIC_API_KEY", "claude-key");
	vi.stubEnv("SPEECHMATICS_API_KEY", "speechmatics-key");
	vi.stubEnv("ELEVEN_API_KEY", "eleven-key");
});

it("hears with Speechmatics, thinks with Claude and speaks with ElevenLabs", async () => {
	const { voiceModels, STT } = await freshModels();
	const models = voiceModels("ar");
	expect(models.stt).toBeInstanceOf(STT);
	expect(models.llm.model).toBe(VOICE_MODELS.llm);
	expect(models.tts.model).toBe("eleven_v4_turbo");
});

it("keeps one Claude client, its connection open between turns", async () => {
	const { voiceModels } = await freshModels();
	voiceModels("ar");
	voiceModels("en");
	expect(clients).toHaveLength(1);
	const [client] = clients;
	expect(client?.apiKey).toBe("claude-key");
	expect(client?.maxRetries).toBe(2);
	expect(client?.httpAgent).toBeInstanceOf(Agent);
});

it("is not made without its API keys", async () => {
	vi.stubEnv("ELEVEN_API_KEY", undefined);
	const { voiceModels } = await freshModels();
	expect(() => voiceModels("en")).toThrow();
});
