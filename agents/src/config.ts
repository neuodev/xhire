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
 * The invoker's settings, from EGRESS_INVOKER_URL and EGRESS_TOKEN: null when neither is set
 * (or both are left empty in .env), as locally. One set without the other fails the check below.
 */
function egressInvoker() {
	const url = process.env.EGRESS_INVOKER_URL;
	const token = process.env.EGRESS_TOKEN;
	if (!url && !token) return null;
	return { url, token };
}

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
		 * The invoker (invoker/), which wakes an interview's Egress container on Cloudflare before
		 * the agent records the call: set in production only, with the invoker's EGRESS_TOKEN.
		 * Locally neither is set, and docker-compose's Egress, always running, records the calls.
		 */
		egressInvoker: z
			.strictObject({ url: z.url({ protocol: /^https?$/ }), token: z.string().min(1) })
			.nullable(),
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
		egressInvoker: egressInvoker(),
		anthropicApiKey: process.env.ANTHROPIC_API_KEY,
		speechmaticsApiKey: process.env.SPEECHMATICS_API_KEY,
		elevenApiKey: process.env.ELEVEN_API_KEY,
	});
