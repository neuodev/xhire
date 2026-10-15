import { existsSync } from "node:fs";
import { z } from "zod";

/**
 * Locally the settings come from agents/.env (see .env.example); on the VPS they are real
 * environment variables. loadEnvFile never overwrites a variable that is already set, so a
 * real environment variable wins over the file.
 */
const ENV_FILE = new URL("../.env", import.meta.url);
if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

/** Reads a blank value in .env (`VOICE_TTS_VOICE=`) as unset. */
function blankAsUnset<T extends z.ZodType>(schema: T) {
	return z.preprocess((value) => (value === "" ? undefined : value), schema);
}

/** A key the agents start without. */
const OptionalKey = blankAsUnset(z.string().optional());

/** The agents' settings, checked once on start; a missing required one stops the process. */
export const config = z
	.strictObject({
		/** Our LiveKit server, e.g. `ws://localhost:7880`. */
		livekitUrl: z.url({ protocol: /^wss?$/ }),
		/** Our LiveKit server's key pair. */
		livekitApiKey: z.string().min(1),
		/** The secret of that pair. */
		livekitApiSecret: z.string().min(1),
		/** Claude, for job drafting and voice calls. */
		anthropicApiKey: z.string().min(1),
		/** A LiveKit Cloud key pair for LiveKit Inference, apart from our own LiveKit server's. */
		inferenceApiKey: OptionalKey,
		/** The secret of that pair. */
		inferenceApiSecret: OptionalKey,
		/** Speechmatics, for speech-to-text. */
		speechmaticsApiKey: z.string().min(1),
		/** ElevenLabs, for text-to-speech. */
		elevenApiKey: z.string().min(1),
		/** Voice call choices. */
		voice: z.strictObject({
			/** Haiku answers sooner; Sonnet writes better. */
			llm: blankAsUnset(
				z.enum(["claude-haiku-5-5", "claude-sonnet-5-5"]).default("claude-haiku-5-5"),
			),
			/** The ElevenLabs voice id; unset, its default voice. */
			ttsVoice: blankAsUnset(z.string().optional()),
		}),
	})
	.parse({
		livekitUrl: process.env.LIVEKIT_URL,
		livekitApiKey: process.env.LIVEKIT_API_KEY,
		livekitApiSecret: process.env.LIVEKIT_API_SECRET,
		anthropicApiKey: process.env.ANTHROPIC_API_KEY,
		inferenceApiKey: process.env.LIVEKIT_INFERENCE_API_KEY,
		inferenceApiSecret: process.env.LIVEKIT_INFERENCE_API_SECRET,
		speechmaticsApiKey: process.env.SPEECHMATICS_API_KEY,
		elevenApiKey: process.env.ELEVEN_API_KEY,
		voice: {
			llm: process.env.VOICE_LLM_MODEL,
			ttsVoice: process.env.VOICE_TTS_VOICE,
		},
	});
