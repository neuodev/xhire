import { existsSync } from "node:fs";
import { z } from "zod";

/**
 * Locally the settings come from agents/.env (see .env.example); on the VPS they are real
 * environment variables. loadEnvFile never overwrites a variable that is already set, so a
 * real environment variable wins over the file.
 */
const ENV_FILE = new URL("../.env", import.meta.url);
if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

export const config = z
	.strictObject({
		livekitUrl: z.url({ protocol: /^wss?$/ }),
		livekitApiKey: z.string().min(1),
		livekitApiSecret: z.string().min(1),
		anthropicApiKey: z.string().min(1),
	})
	.parse({
		livekitUrl: process.env.LIVEKIT_URL,
		livekitApiKey: process.env.LIVEKIT_API_KEY,
		livekitApiSecret: process.env.LIVEKIT_API_SECRET,
		anthropicApiKey: process.env.ANTHROPIC_API_KEY,
	});
