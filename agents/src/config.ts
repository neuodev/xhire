import { existsSync } from "node:fs";
import { CLOUDFLARE, hosts, isProd, once } from "@xhire/common";
import { z } from "zod";

/**
 * The agent's settings. Where our services are is no setting: it follows the environment
 * (@xhire/common, hosts.ts), the local stack's in development and *.xhire.net in production, as
 * NODE_ENV says (agents/Dockerfile sets production). Only what is secret comes from the
 * environment: keys, tokens and, in development, the local D1 file's path.
 *
 * Locally those come from agents/.env (see .env.example); in production they are its container's
 * environment variables, which the containers Worker sets as it starts it. loadEnvFile never
 * overwrites a variable that is already set, so a real environment variable wins over the file. It
 * runs when this module is first imported, before main.ts starts LiveKit's CLI, which reads
 * LiveKit's key pair from the environment.
 */
const ENV_FILE = new URL("../.env", import.meta.url);
if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

/**
 * Where the tasks' database is: D1 over its REST API, the call's deployment's (database.ts), or a
 * local SQLite file.
 */
type DatabaseSettings = { kind: "remote" } | { kind: "local"; file: string };

/**
 * Each group of settings is parsed the first time it is read, so a setting only some tasks need
 * (an API key) never stops the worker from starting, nor a script that does not use it. Both
 * deployments' calls run on these same settings, the vault's production ones; what differs, the
 * database, the bucket and the workflows reached, comes from the call's own metadata.
 */
export const config = {
	/**
	 * LiveKit's server, ws://localhost:7880 locally and wss://livekit.xhire.net live, and its key
	 * pair: main.ts hands the CLI the server, which reads the pair from the environment itself; the
	 * agent also calls LiveKit's API with them, to record calls.
	 */
	livekit: once(() => ({
		url: hosts().livekit,
		...z.strictObject({ apiKey: z.string().min(1), apiSecret: z.string().min(1) }).parse({
			apiKey: process.env.LIVEKIT_API_KEY,
			apiSecret: process.env.LIVEKIT_API_SECRET,
		}),
	})),

	/**
	 * The containers Worker (containers/), which wakes an interview's Egress container before
	 * the agent records the call, with its EGRESS_TOKEN: on Cloudflare in production, and
	 * `pnpm containers dev` locally, which starts it in local Docker.
	 */
	containers: once(() => ({
		url: hosts().containers,
		...z.strictObject({ token: z.string().min(1) }).parse({ token: process.env.EGRESS_TOKEN }),
	})),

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
	 * R2's S3 API, over the buckets web keeps each deployment's files in (BUCKET_BY_DEPLOYMENT),
	 * where each call's Claude requests and transcript are archived (archive.ts), and its recordings
	 * uploaded (recording.ts), in the call's folder's bucket: r2dev locally (http://localhost:9100,
	 * any keys), as the engine reaches it; R2's own endpoint in production, with an R2 API token's
	 * S3 keys, which reach both deployments' buckets.
	 */
	r2: once(() => ({
		endpoint: hosts().r2,
		...z
			.strictObject({ accessKeyId: z.string().min(1), secretAccessKey: z.string().min(1) })
			.parse({
				accessKeyId: process.env.R2_ACCESS_KEY_ID,
				secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
			}),
	})),

	/**
	 * Where every task reads and writes (database.ts), by the environment: in production the call's
	 * deployment's D1 database (DATABASE_BY_DEPLOYMENT) over its REST API; in development the SQLite
	 * file `pnpm web dev` keeps its local D1 in (D1_FILE, named by a hash, which ./start.sh fills
	 * in), as the engine does.
	 *   production  → { kind: "remote" }
	 *   development → { kind: "local", file: "../web/.wrangler/state/v3/d1/…/<hash>.sqlite" }
	 */
	database: once((): DatabaseSettings => {
		if (isProd()) return { kind: "remote" };
		return {
			kind: "local",
			...z.strictObject({ file: z.string().min(1) }).parse({ file: process.env.D1_FILE }),
		};
	}),

	/**
	 * Our AI Gateway (main.ts, GATEWAY_ID), which the pipeline's open-weight LLMs on Workers AI are
	 * called through, billed to its prepaid credits (its Workers AI billing set to "Unified billing"):
	 * the account (CLOUDFLARE.account), and a token with the Workers AI Read permission. Read only when
	 * a call runs on one of them.
	 */
	gateway: once(() => ({
		accountId: CLOUDFLARE.account,
		...z.strictObject({ token: z.string().min(1) }).parse({ token: process.env.AI_GATEWAY_TOKEN }),
	})),

	/** Cloudflare's REST API, for D1 in production: a token with the D1 Edit permission. */
	cloudflare: once(() => ({
		accountId: CLOUDFLARE.account,
		...z
			.strictObject({ token: z.string().min(1) })
			.parse({ token: process.env.CLOUDFLARE_API_TOKEN }),
	})),

	/**
	 * Temporal's HTTP API, which the interviewer tells the application's workflow the interview
	 * ended through (workflows.ts), with the JWT the server requires.
	 */
	temporal: once(() => ({
		url: hosts().temporal.http,
		...z
			.strictObject({ apiKey: z.string().min(1) })
			.parse({ apiKey: process.env.TEMPORAL_API_KEY }),
	})),
};
