import { existsSync } from "node:fs";
import { once } from "@xhire/common";
import { z } from "zod";

/**
 * Locally the settings come from agents/.env (see .env.example); on the VPS they are real
 * environment variables. loadEnvFile never overwrites a variable that is already set, so a
 * real environment variable wins over the file. It runs when this module is first imported,
 * before main.ts starts LiveKit's CLI, which reads its own settings (LIVEKIT_URL and its key
 * pair) from the environment.
 */
const ENV_FILE = new URL("../.env", import.meta.url);
if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

/**
 * Each group of settings is parsed the first time it is read, so a setting only some tasks need
 * (an API key) never stops the worker from starting, nor a script that does not use it.
 */
export const config = {
	/**
	 * LiveKit's server, ws:// locally and wss:// live, and its key pair: the CLI reads them from
	 * the environment itself; the agent also calls LiveKit's API with them, to record calls.
	 */
	livekit: once(() =>
		z
			.strictObject({
				url: z.url({ protocol: /^wss?$/ }),
				apiKey: z.string().min(1),
				apiSecret: z.string().min(1),
			})
			.parse({
				url: process.env.LIVEKIT_URL,
				apiKey: process.env.LIVEKIT_API_KEY,
				apiSecret: process.env.LIVEKIT_API_SECRET,
			}),
	),

	/**
	 * The containers Worker (containers/), which wakes an interview's Egress container before
	 * the agent records the call, with its EGRESS_TOKEN: on Cloudflare in production, and
	 * `pnpm containers dev` locally, which starts it in local Docker.
	 */
	containers: once(() =>
		z
			.strictObject({
				url: z.url({ protocol: /^https?$/ }),
				token: z.string().min(1),
			})
			.parse({ url: process.env.CONTAINERS_URL, token: process.env.EGRESS_TOKEN }),
	),

	/** Claude, for job drafting and voice calls. */
	anthropic: once(() =>
		z.strictObject({ apiKey: z.string().min(1) }).parse({ apiKey: process.env.ANTHROPIC_API_KEY }),
	),

	/** Speechmatics, for speech-to-text. */
	speechmatics: once(() =>
		z
			.strictObject({ apiKey: z.string().min(1) })
			.parse({ apiKey: process.env.SPEECHMATICS_API_KEY }),
	),

	/** ElevenLabs, for text-to-speech. */
	eleven: once(() =>
		z.strictObject({ apiKey: z.string().min(1) }).parse({ apiKey: process.env.ELEVEN_API_KEY }),
	),

	/**
	 * Where the interviewer reads and marks the interview (database.ts): the D1 database over its
	 * REST API in production (D1_DATABASE_ID), or in development the SQLite file `pnpm web dev`
	 * keeps its local D1 in (D1_FILE), as the engine does. Exactly one is set.
	 */
	database: once(() =>
		z
			.union([
				z.strictObject({ kind: z.literal("remote"), databaseId: z.string().min(1) }),
				z.strictObject({ kind: z.literal("local"), file: z.string().min(1) }),
			])
			.parse(databaseSettings()),
	),

	/** Cloudflare's REST API, for D1 in production: a token with the D1 Edit permission. */
	cloudflare: once(() =>
		z.strictObject({ accountId: z.string().min(1), token: z.string().min(1) }).parse({
			accountId: process.env.CLOUDFLARE_ACCOUNT_ID,
			token: process.env.CLOUDFLARE_API_TOKEN,
		}),
	),

	/**
	 * Temporal's HTTP API, which the interviewer tells the application's workflow the interview
	 * ended through (workflows.ts), with the JWT the server requires.
	 */
	temporal: once(() =>
		z
			.strictObject({ url: z.url({ protocol: /^https?$/ }), apiKey: z.string().min(1) })
			.parse({ url: process.env.TEMPORAL_HTTP_URL, apiKey: process.env.TEMPORAL_API_KEY }),
	),
};

/** D1_FILE wins locally; without it, or left empty in .env, the remote database. */
function databaseSettings() {
	const file = process.env.D1_FILE;
	if (file) return { kind: "local", file };
	return { kind: "remote", databaseId: process.env.D1_DATABASE_ID };
}
