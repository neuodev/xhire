import { existsSync } from "node:fs";
import { z } from "zod";

// Locally the settings come from engine/.env (see .env.example); in production the invoker
// sets them when it starts the container. loadEnvFile never overwrites a variable that is
// already set, so a real environment variable wins over the file.
const ENV_FILE = new URL("../.env", import.meta.url);
if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

export const config = z
	.strictObject({
		address: z.string().min(1),
		// A JWT from scripts/src/temporal-token.ts; the server rejects every call without one.
		apiKey: z.string().min(1),
		// On unless "false": production reaches Temporal through TLS, the local stack is
		// plaintext.
		tls: z
			.enum(["true", "false"])
			.default("true")
			.transform((value) => value === "true"),
	})
	.parse({
		address: process.env.TEMPORAL_ADDRESS,
		apiKey: process.env.TEMPORAL_API_KEY,
		tls: process.env.TEMPORAL_TLS,
	});
