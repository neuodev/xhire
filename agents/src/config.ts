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
 * The agents' settings, checked once on start; a missing one stops the process. LiveKit's CLI
 * reads its own (LIVEKIT_URL and its key pair) from the environment; they are checked here too,
 * as the agent also calls LiveKit's API with them, to record calls.
 */
export const config = z
	.strictObject({
		/** LiveKit's server, ws:// locally and wss:// live; its API is at the same address. */
		livekitUrl: z.url({ protocol: /^wss?$/ }),
		livekitApiKey: z.string().min(1),
		livekitApiSecret: z.string().min(1),
		/**
		 * The containers Worker (containers/), which wakes an interview's Egress container before
		 * the agent records the call, with its EGRESS_TOKEN: on Cloudflare in production, and
		 * `pnpm containers dev` locally, which starts it in local Docker.
		 */
		containers: z.strictObject({
			url: z.url({ protocol: /^https?$/ }),
			token: z.string().min(1),
		}),
		/** Claude, for job drafting and voice calls. */
		anthropicApiKey: z.string().min(1),
		/** Speechmatics, for speech-to-text. */
		speechmaticsApiKey: z.string().min(1),
		/** ElevenLabs, for text-to-speech. */
		elevenApiKey: z.string().min(1),
	})
	.parse({
		livekitUrl: process.env.LIVEKIT_URL,
		livekitApiKey: process.env.LIVEKIT_API_KEY,
		livekitApiSecret: process.env.LIVEKIT_API_SECRET,
		containers: { url: process.env.CONTAINERS_URL, token: process.env.EGRESS_TOKEN },
		anthropicApiKey: process.env.ANTHROPIC_API_KEY,
		speechmaticsApiKey: process.env.SPEECHMATICS_API_KEY,
		elevenApiKey: process.env.ELEVEN_API_KEY,
	});
