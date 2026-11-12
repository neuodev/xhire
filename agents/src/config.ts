import { existsSync } from "node:fs";
import { once } from "@xhire/common";
import { z } from "zod";

/**
 * Locally the settings come from agents/.env (see .env.example); in production they are its
 * container's environment variables (agents/Dockerfile), which the containers Worker sets as it
 * starts it. loadEnvFile never overwrites a variable that is already set, so a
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

	/** Claude, which the voice calls think with. */
	anthropic: once(() =>
		z.strictObject({ key: z.string().min(1) }).parse({ key: process.env.ANTHROPIC_API_KEY }),
	),

	/** ElevenLabs, for speech-to-text and text-to-speech: its key needs both permissions. */
	eleven: once(() =>
		z.strictObject({ key: z.string().min(1) }).parse({ key: process.env.ELEVEN_API_KEY }),
	),

	/** OpenAI, for a call on its Realtime or Live model; read only when one runs. */
	openai: once(() =>
		z.strictObject({ key: z.string().min(1) }).parse({ key: process.env.OPENAI_API_KEY }),
	),

	/**
	 * Google's Gemini API (AI Studio), for a call on a Gemini Live model; read only when one runs.
	 * Gemini 3.5 Transcribe and Gemini's text-to-speech run on Vertex AI instead (vertex below), whose
	 * limits are not AI Studio's tiers; this key stays, to switch them back to it.
	 */
	gemini: once(() =>
		z.strictObject({ key: z.string().min(1) }).parse({ key: process.env.GEMINI_API_KEY }),
	),

	/**
	 * Gemini on Vertex AI (vertex.ts), for Gemini 3.5 Transcribe and Gemini's text-to-speech: a key of
	 * our Google Cloud project restricted to the Agent Platform API; read only when one runs.
	 */
	vertex: once(() =>
		z.strictObject({ key: z.string().min(1) }).parse({ key: process.env.VERTEX_API_KEY }),
	),

	/**
	 * The bucket web keeps its files in, over R2's S3 API, where each call's Claude requests and
	 * transcript are archived (archive.ts): r2dev locally (http://localhost:9100, any keys), as the
	 * engine reaches it; R2's own endpoint in production, with an R2 API token's S3 keys.
	 */
	r2: once(() =>
		z
			.strictObject({
				endpoint: z.url({ protocol: /^https?$/ }),
				accessKeyId: z.string().min(1),
				secretAccessKey: z.string().min(1),
				bucket: z.string().min(1),
			})
			.parse({
				endpoint: process.env.R2_S3_ENDPOINT,
				accessKeyId: process.env.R2_ACCESS_KEY_ID,
				secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
				bucket: process.env.R2_BUCKET,
			}),
	),

	/**
	 * Where every task reads and writes (database.ts): the D1 database over its
	 * REST API in production (D1_DATABASE_ID), or in development the SQLite file `pnpm web dev`
	 * keeps its local D1 in (D1_FILE), as the engine does. Exactly one is set.
	 */
	database: once(() =>
		z
			.union([
				z.strictObject({ kind: z.literal("remote"), databaseId: z.string().min(1) }),
				z.strictObject({ kind: z.literal("local"), file: z.string().min(1) }),
			])
			.parse(readDatabaseSettings()),
	),

	/**
	 * Our AI Gateway (main.ts, GATEWAY_ID), which the pipeline's open-weight LLMs on Workers AI are
	 * called through, billed to its prepaid credits (its Workers AI billing set to "Unified billing"):
	 * the account, and a token with the Workers AI Read permission. Read only when a call runs on one
	 * of them.
	 */
	gateway: once(() =>
		z.strictObject({ accountId: z.string().min(1), token: z.string().min(1) }).parse({
			accountId: process.env.CLOUDFLARE_ACCOUNT_ID,
			token: process.env.AI_GATEWAY_TOKEN,
		}),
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
function readDatabaseSettings() {
	const file = process.env.D1_FILE;
	if (file) return { kind: "local", file };
	return { kind: "remote", databaseId: process.env.D1_DATABASE_ID };
}
