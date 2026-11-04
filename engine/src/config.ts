import { existsSync } from "node:fs";
import { once, REQUEST_MODES } from "@xhire/common";
import { z } from "zod";

/**
 * Locally the settings come from engine/.env (see .env.example); in production the containers
 * Worker sets them when it starts the container. loadEnvFile never overwrites a variable that is
 * already set, so a real environment variable wins over the file.
 */
const ENV_FILE = new URL("../.env", import.meta.url);
if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

/**
 * Each group of settings is parsed the first time it is read, so a setting only the activities
 * need (an API token) never stops the worker from starting, nor a test that does not use it.
 */
export const config = {
	/** Temporal, reached two ways: each parsed on its own, so the worker starts without `http`. */
	temporal: {
		/** The server's gRPC API, which the worker polls. */
		grpc: once(() =>
			z
				.strictObject({
					address: z.string().min(1),
					/** A JWT from scripts/src/temporal-token.ts; the server rejects every call without one. */
					apiKey: z.string().min(1),
					/** On unless "false": production reaches Temporal through TLS, the local stack is plaintext. */
					tls: z
						.enum(["true", "false"])
						.default("true")
						.transform((value) => value === "true"),
				})
				.parse({
					address: process.env.TEMPORAL_ADDRESS,
					apiKey: process.env.TEMPORAL_API_KEY,
					tls: process.env.TEMPORAL_TLS,
				}),
		),
		/** The server's HTTP API, as web and the agents reach it, for a workflow signalling another. */
		http: once(() =>
			z
				.strictObject({ url: z.url({ protocol: /^https?$/ }), apiKey: z.string().min(1) })
				.parse({ url: process.env.TEMPORAL_HTTP_URL, apiKey: process.env.TEMPORAL_API_KEY }),
		),
	},

	/**
	 * Cloudflare's REST API: Workers AI (Clef), Email Sending and, in production, D1. The token
	 * needs the Workers AI Read, Email Sending Edit and D1 Edit permissions; R2 is reached over its
	 * S3 API (config.r2).
	 */
	cloudflare: once(() =>
		z.strictObject({ accountId: z.string().min(1), token: z.string().min(1) }).parse({
			accountId: process.env.CLOUDFLARE_ACCOUNT_ID,
			token: process.env.CLOUDFLARE_API_TOKEN,
		}),
	),

	/**
	 * Where the models' queries run: the D1 database over its REST API in production
	 * (D1_DATABASE_ID), or in development the SQLite file `pnpm web dev` keeps its local D1 in
	 * (D1_FILE). Exactly one is set.
	 */
	database: once(() =>
		z
			.union([
				z.strictObject({ kind: z.literal("remote"), databaseId: z.string().min(1) }),
				z.strictObject({ kind: z.literal("local"), file: z.string().min(1) }),
			])
			.parse(databaseSettings()),
	),

	/**
	 * The R2 bucket web keeps its files in (R2_BUCKET, web's wrangler.jsonc), over R2's S3 API
	 * (clients/r2.ts): the CVs the engine reads, the prompts and plans it writes, and the Temporal
	 * payloads too large for a run's history (codec/). In production R2's own endpoint, with an
	 * R2 API token's S3 keys; locally r2dev, which serves that API over web's local bucket and
	 * takes any keys.
	 */
	r2: once(() =>
		z
			.strictObject({
				endpoint: z.url(),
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
	 * LiveKit's server API (clients/livekit.ts), which the engine reads the interviews' rooms from:
	 * the local server, or the VPS's in production, with an API key pair.
	 */
	livekit: once(() =>
		z
			.strictObject({
				url: z.string().min(1),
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
	 * Claude (clients/anthropic.ts), and how requests reach it (ANTHROPIC_MODE): through the
	 * Batch API, at half price, answered within minutes to 24 hours, in production (`batch`, the
	 * default); or straight to the Messages API, answered in the same call, in development
	 * (`direct`), where nobody wants to wait.
	 */
	anthropic: once(() =>
		z
			.strictObject({
				apiKey: z.string().min(1),
				mode: z.enum(REQUEST_MODES).default("batch"),
			})
			// Left empty in .env, ANTHROPIC_MODE is unset: the default.
			.parse({
				apiKey: process.env.ANTHROPIC_API_KEY,
				mode: process.env.ANTHROPIC_MODE || undefined,
			}),
	),

	/**
	 * Redis, which keeps offloaded payloads close for the replays that read them again
	 * (codec/cache.ts): redis:// locally, rediss:// with a password on the VPS.
	 */
	redis: once(() =>
		z
			.strictObject({ url: z.string().regex(/^rediss?:\/\//u) })
			.parse({ url: process.env.REDIS_URL }),
	),

	/**
	 * The web app's public origin, as web's APP_URL: the agent hands recruiters the links to
	 * their jobs on it (https://xhire.net/<code>), and emails link candidates to their pages.
	 */
	app: once(() =>
		z.strictObject({ url: z.url({ protocol: /^https?$/u }) }).parse({ url: process.env.APP_URL }),
	),

	/**
	 * Clerk's Backend API (clients/clerk.ts), which holds people's names and emails: the agent
	 * reads applicants' from it, as their page does. The instance's secret key, as web's.
	 */
	clerk: once(() =>
		z
			.strictObject({ secretKey: z.string().min(1) })
			.parse({ secretKey: process.env.CLERK_SECRET_KEY }),
	),

	/**
	 * The agent's live stream (@xhire/workflows, stream.ts), which the agent's pages watch as it
	 * writes: web's Worker (https://xhire.net), or locally web's explorer (http://localhost:8787);
	 * and the secret web shares with the engine to publish to it.
	 */
	stream: once(() =>
		z
			.strictObject({ url: z.url({ protocol: /^https?$/u }), secret: z.string().min(1) })
			.parse({ url: process.env.STREAM_URL, secret: process.env.STREAM_SECRET }),
	),

	/** Apify runs the LinkedIn scrapers (activities/linkedin). */
	apify: once(() =>
		z.strictObject({ token: z.string().min(1) }).parse({ token: process.env.APIFY_TOKEN }),
	),

	/**
	 * GitHub's GraphQL API (activities/github), which answers no request without a token, even
	 * for public data. The token reads public repositories only and needs no other permission.
	 */
	github: once(() =>
		z.strictObject({ token: z.string().min(1) }).parse({ token: process.env.GITHUB_TOKEN }),
	),
};

/** D1_FILE wins locally; without it, or left empty in .env, the remote database. */
function databaseSettings() {
	const file = process.env.D1_FILE;
	if (file) return { kind: "local", file };
	return { kind: "remote", databaseId: process.env.D1_DATABASE_ID };
}
