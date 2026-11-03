import { z } from "zod";

import type { EngineContainer } from "@/container";
import type { EgressContainer } from "@/egress";

export interface Env {
	/**
	 * Shared secret Temporal's Worker Controller (its cloudflare-container compute provider)
	 * presents. Set with `wrangler secret put`.
	 */
	WORKER_CONTROLLER_TOKEN: string;

	TEMPORAL_ADDRESS: string;
	/** Temporal's HTTP API, for the job workflow starting its applications'. */
	TEMPORAL_HTTP_URL: string;
	/**
	 * JWT the engine presents to Temporal (scripts/src/temporal-token.ts). Set with
	 * `wrangler secret put`.
	 */
	TEMPORAL_API_KEY: string;

	/**
	 * What the engine's activities reach (engine/src/config.ts), passed on as they are: D1, R2
	 * and Workers AI on this account, Apify, GitHub, and Claude (through the Batch API, as
	 * ANTHROPIC_MODE is left unset). The tokens are set with `wrangler secret put`. Its payload
	 * codec shares Egress's R2 S3 credentials and Redis, below.
	 */
	CLOUDFLARE_ACCOUNT_ID: string;
	D1_DATABASE_ID: string;
	R2_BUCKET: string;
	CLOUDFLARE_API_TOKEN: string;
	APIFY_TOKEN: string;
	GITHUB_TOKEN: string;
	ANTHROPIC_API_KEY: string;

	/**
	 * What the agent reaches (engine/src/config.ts): the web app's origin, for its jobs' links;
	 * Clerk, for applicants' names (the secret key, web's); and web's live stream of the agent's
	 * sessions, with the secret web shares with the engine. The secrets are set with
	 * `wrangler secret put`.
	 */
	APP_URL: string;
	CLERK_SECRET_KEY: string;
	STREAM_URL: string;
	STREAM_SECRET: string;

	/**
	 * One binding per live Worker Deployment Version, named UPPER_SNAKE of
	 * <deployment>-<build>. Adding a version means adding it here, in wrangler.jsonc,
	 * and in the containerBindings map.
	 */
	ENGINE_V1: DurableObjectNamespace<EngineContainer>;

	/**
	 * Shared secret our LiveKit agent presents to POST /egress, apart from WORKER_CONTROLLER_TOKEN
	 * so neither caller can act as the other. Set with `wrangler secret put`.
	 */
	EGRESS_TOKEN: string;

	/**
	 * What Egress reaches (src/egress.ts): LiveKit's server and its key pair; the Redis LiveKit
	 * hands recordings over (host:port), behind TLS when REDIS_TLS is "true", as on the VPS; and
	 * the S3 API of the bucket, R2's in production and r2dev's locally, with a key pair (an R2 API
	 * token with Object Read & Write on R2_BUCKET). On production the keys, the secret and the
	 * password are set with `wrangler secret put`; locally they come from .dev.vars.
	 */
	LIVEKIT_URL: string;
	LIVEKIT_API_KEY: string;
	LIVEKIT_API_SECRET: string;
	REDIS_ADDRESS: string;
	REDIS_PASSWORD: string;
	REDIS_TLS: string;
	R2_S3_ENDPOINT: string;
	R2_ACCESS_KEY_ID: string;
	R2_SECRET_ACCESS_KEY: string;

	/** One Egress container per interview, named by its LiveKit room. */
	EGRESS: DurableObjectNamespace<EgressContainer>;
}

/**
 * Body our agent sends POST /egress: the LiveKit room it is about to record, e.g.
 * { "room": "screening-interview-9c1e…" }. The room names the interview's container, so waking
 * it twice wakes the same one.
 */
export const wakeEgressSchema = z.strictObject({ room: z.string().min(1) });

/**
 * Body sent by the cloudflare-container compute provider. The snake_case keys are
 * the provider's JSON tags and must not drift from cloudflare.go; the transform
 * keeps that naming confined to the wire boundary so the rest of the Worker is
 * camelCase.
 */
export const invokeRequestSchema = z
	.object({
		namespace: z.string().min(1),
		deployment: z.string().min(1),
		build_id: z.string().min(1),
		/**
		 * Durable Objects are singletons per ID, so the pool is the only source of
		 * horizontal scale. The provider clamps this too, but never trust the wire.
		 */
		pool_size: z.int().min(1).max(64).default(1),
		validate: z.boolean().default(false),
	})
	.transform(({ build_id, pool_size, ...rest }) => ({
		...rest,
		buildId: build_id,
		poolSize: pool_size,
	}));

export type InvokeRequest = z.infer<typeof invokeRequestSchema>;
