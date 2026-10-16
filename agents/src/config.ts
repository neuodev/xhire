import { existsSync } from "node:fs";
import { z } from "zod";

/**
 * Locally the settings come from agents/.env (see .env.example); on the VPS they are real
 * environment variables. loadEnvFile never overwrites a variable that is already set, so a
 * real environment variable wins over the file.
 */
const ENV_FILE = new URL("../.env", import.meta.url);
if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

/**
 * The agents' settings, checked once on start; a missing one stops the process. LiveKit reads
 * its own (LIVEKIT_URL and its key pair) from the environment.
 */
export const config = z
	.strictObject({
		/** Claude, for job drafting and voice calls. */
		anthropicApiKey: z.string().min(1),
		/** Speechmatics, for speech-to-text. */
		speechmaticsApiKey: z.string().min(1),
		/** ElevenLabs, for text-to-speech. */
		elevenApiKey: z.string().min(1),
	})
	.parse({
		anthropicApiKey: process.env.ANTHROPIC_API_KEY,
		speechmaticsApiKey: process.env.SPEECHMATICS_API_KEY,
		elevenApiKey: process.env.ELEVEN_API_KEY,
	});
