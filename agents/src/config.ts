import { existsSync } from "node:fs";
import { LLM_MODELS, STT_MODELS, TTS_MODELS, VOICE_MODELS } from "@xhire/common";
import { z } from "zod";

/**
 * Locally the settings come from agents/.env (see .env.example); on the VPS they are real
 * environment variables. loadEnvFile never overwrites a variable that is already set, so a
 * real environment variable wins over the file.
 */
const ENV_FILE = new URL("../.env", import.meta.url);
if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

/** Reads a blank value in .env (`DEEPGRAM_API_KEY=`) as unset. */
function blankAsUnset<T extends z.ZodType>(schema: T) {
	return z.preprocess((value) => (value === "" ? undefined : value), schema);
}

/** A voice provider's key, optional so job drafting runs without it. */
const OptionalKey = blankAsUnset(z.string().optional());

export const config = z
	.strictObject({
		livekitUrl: z.url({ protocol: /^wss?$/ }),
		livekitApiKey: z.string().min(1),
		livekitApiSecret: z.string().min(1),
		anthropicApiKey: z.string().min(1),
		deepgramApiKey: OptionalKey,
		cartesiaApiKey: OptionalKey,
		elevenApiKey: OptionalKey,
		/** VOICE_MODELS, unless .env overrides a slot. */
		voice: z.strictObject({
			stt: blankAsUnset(z.enum(STT_MODELS).default(VOICE_MODELS.stt)),
			llm: blankAsUnset(z.enum(LLM_MODELS).default(VOICE_MODELS.llm)),
			tts: blankAsUnset(z.enum(TTS_MODELS).default(VOICE_MODELS.tts)),
			/** The text-to-speech voice id; unset, the default voice. */
			ttsVoice: blankAsUnset(z.string().optional()),
		}),
	})
	.parse({
		livekitUrl: process.env.LIVEKIT_URL,
		livekitApiKey: process.env.LIVEKIT_API_KEY,
		livekitApiSecret: process.env.LIVEKIT_API_SECRET,
		anthropicApiKey: process.env.ANTHROPIC_API_KEY,
		deepgramApiKey: process.env.DEEPGRAM_API_KEY,
		cartesiaApiKey: process.env.CARTESIA_API_KEY,
		elevenApiKey: process.env.ELEVEN_API_KEY,
		voice: {
			stt: process.env.VOICE_STT_MODEL,
			llm: process.env.VOICE_LLM_MODEL,
			tts: process.env.VOICE_TTS_MODEL,
			ttsVoice: process.env.VOICE_TTS_VOICE,
		},
	});
