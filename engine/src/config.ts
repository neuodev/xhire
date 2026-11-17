/**
 * The engine's settings. Where each service is comes from @xhire/common (hosts.ts), by the
 * environment NODE_ENV names: the local stack in development, *.xhire.net in production, where our
 * Dockerfile sets NODE_ENV. Only the secrets are environment variables: locally from engine/.env
 * (see .env.example), in production from the containers Worker, which sets them as it starts the
 * container. loadEnvFile never overwrites a variable that is already set, so a real environment
 * variable wins over the file.
 *
 *   development  config.livekit().url → ws://localhost:7880
 *   production   config.livekit().url → wss://livekit.xhire.net
 *
 * Both deployments (main and preview) run on these same settings, the vault's production ones:
 * only their database, bucket and web address differ, which follow the running activity's
 * deployment (deployment.ts) where they are read.
 */
import { existsSync } from "node:fs";
import {
	buildRedisUrl,
	CLOUDFLARE,
	hosts,
	isDev,
	isProd,
	once,
	type RequestMode,
} from "@xhire/common";
import { z } from "zod";

import { readCurrentDeployment } from "@/deployment";

/** engine/.env, which only this machine has. */
const ENV_FILE = new URL("../.env", import.meta.url);
if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

/**
 * Each group of settings is parsed the first time it is read, so a setting only the activities
 * need (an API token) never stops the worker from starting, nor a test that does not use it.
 */
export const config = {
	/**
	 * Temporal: its gRPC API, which the worker polls, its HTTP API, which the job workflow starts
	 * its applications' through, whether gRPC is behind TLS, and the JWT every call presents (from
	 * scripts/src/temporal/token.ts):
	 *   development → { grpc: "localhost:7233", http: "http://localhost:7243", tls: false, apiKey }
	 *   production  → { grpc: "temporal.xhire.net:443", http: "https://temporal.xhire.net", tls: true, apiKey }
	 */
	temporal: once(() => ({
		...hosts().temporal,
		apiKey: z.string().min(1).parse(process.env.TEMPORAL_API_KEY),
	})),

	/**
	 * Cloudflare's REST API: Workers AI (Clef), Email Sending and, in production, D1, on our
	 * account (CLOUDFLARE.account). The token needs the Workers AI Read, Email Sending Edit and D1
	 * Edit permissions; R2 is reached over its S3 API (config.r2).
	 */
	cloudflare: once(() => ({
		accountId: CLOUDFLARE.account,
		token: z.string().min(1).parse(process.env.CLOUDFLARE_API_TOKEN),
	})),

	/**
	 * Where the models' queries run (database.ts), by the environment:
	 *   production   → D1 over its REST API, each deployment's own (DATABASE_BY_DEPLOYMENT):
	 *                  { kind: "remote" }
	 *   development  → the SQLite file `pnpm web dev` keeps its local D1 in, D1_FILE, which
	 *                  ./start.sh fills in, as wrangler names it by a hash:
	 *                  { kind: "local", file: "../web/.wrangler/state/v3/d1/…/9f3c….sqlite" }
	 * Development without D1_FILE fails here, as there is no database to reach.
	 */
	database: once(() =>
		z
			.discriminatedUnion("kind", [
				z.strictObject({ kind: z.literal("remote") }),
				z.strictObject({ kind: z.literal("local"), file: z.string().min(1) }),
			])
			.parse(readDatabaseSettings()),
	),

	/**
	 * R2's S3 API (clients/r2.ts), over each deployment's bucket (BUCKET_BY_DEPLOYMENT): the CVs
	 * the engine reads, the prompts and plans it writes, and the Temporal payloads too large for a
	 * run's history (codec/). In production R2's own endpoint, with an R2 API token's S3 keys, which
	 * reach both buckets; locally r2dev, which serves that API over web's local bucket, `xhire`, and
	 * takes any keys:
	 *   development → http://localhost:9100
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
	 * LiveKit's server API (clients/livekit.ts), which the engine reads the interviews' rooms from,
	 * with an API key pair:
	 *   development → ws://localhost:7880
	 *   production  → wss://livekit.xhire.net
	 */
	livekit: once(() => ({
		url: hosts().livekit,
		...z.strictObject({ apiKey: z.string().min(1), apiSecret: z.string().min(1) }).parse({
			apiKey: process.env.LIVEKIT_API_KEY,
			apiSecret: process.env.LIVEKIT_API_SECRET,
		}),
	})),

	/**
	 * Claude (clients/anthropic.ts): its key, and how the running activity's requests reach it,
	 * read on every call, as the deployment is the running activity's (readClaudeMode).
	 */
	anthropic: () => ({ apiKey: readAnthropicKey(), mode: readClaudeMode() }),

	/**
	 * Redis, which keeps offloaded payloads close for the replays that read them again
	 * (codec/cache.ts), as a URL from its host and REDIS_PASSWORD (buildRedisUrl), which only the
	 * VPS's has and .env leaves empty:
	 *   development, ""      → redis://localhost:6379
	 *   production, "s3cret" → rediss://:s3cret@redis.xhire.net:6380
	 */
	redis: once(() => ({
		url: buildRedisUrl(hosts().redis, z.string().parse(process.env.REDIS_PASSWORD)),
	})),

	/**
	 * The web app's public URL, the running activity's deployment's (deployment.ts): the agent
	 * hands recruiters the links to their jobs on it, and emails link candidates to their pages.
	 * Read on every call, as each activity may be another deployment's:
	 *   development                → http://localhost:3000
	 *   production, a main run     → https://xhire.net
	 *   production, a preview run  → https://p.xhire.net
	 */
	app: () => ({ url: hosts().appUrlByDeployment[readCurrentDeployment()] }),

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
	 * writes, and the secret web shares with the engine to publish to it:
	 *   development → web's explorer, http://localhost:8787
	 *   production  → web's Worker, https://xhire.net
	 */
	stream: once(() => ({
		url: hosts().stream,
		secret: z.string().min(1).parse(process.env.STREAM_SECRET),
	})),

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

/**
 * The database's settings, by the environment, before they are parsed (config.database): D1 in
 * production, and the local file in development, which D1_FILE names:
 *   production                   → { kind: "remote" }
 *   development, D1_FILE=…sqlite → { kind: "local", file: "…sqlite" }
 *   development, D1_FILE unset   → { kind: "local", file: undefined }, which fails the parse
 */
function readDatabaseSettings() {
	if (isProd()) return { kind: "remote" };
	return { kind: "local", file: process.env.D1_FILE };
}

/** Claude's API key (ANTHROPIC_API_KEY), parsed the first time it is read. */
const readAnthropicKey = once(() => z.string().min(1).parse(process.env.ANTHROPIC_API_KEY));

/**
 * How the running activity's requests reach Claude: straight to the Messages API, answered in the
 * same call, where someone is watching (the local stack, and the preview deployment's demos); or
 * through the Batch API, at half price, answered within minutes to 24 hours, for main in
 * production, where nobody waits on a plan:
 *   development                          → direct
 *   production, workflow preview:job-7c9e… → direct
 *   production, workflow main:job-7c9e…    → batch
 */
function readClaudeMode(): RequestMode {
	if (isDev()) return "direct";
	if (readCurrentDeployment() === "preview") return "direct";
	return "batch";
}
