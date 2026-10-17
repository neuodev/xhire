import { z } from "zod";

import type { EngineContainer } from "@/container";
import type { EgressContainer } from "@/egress";

export interface Env {
	/** Shared secret the compute provider presents. Set with `wrangler secret put`. */
	INVOKER_TOKEN: string;

	TEMPORAL_ADDRESS: string;
	/**
	 * JWT the engine presents to Temporal (scripts/src/temporal-token.ts). Set with
	 * `wrangler secret put`.
	 */
	TEMPORAL_API_KEY: string;

	/**
	 * What the engine's activities reach (engine/src/config.ts), passed on as they are: D1, R2
	 * and Workers AI on this account, Apify, and GitHub. The tokens are set with
	 * `wrangler secret put`.
	 */
	CLOUDFLARE_ACCOUNT_ID: string;
	D1_DATABASE_ID: string;
	R2_BUCKET: string;
	CLOUDFLARE_API_TOKEN: string;
	APIFY_TOKEN: string;
	GITHUB_TOKEN: string;

	/**
	 * One binding per live Worker Deployment Version, named UPPER_SNAKE of
	 * <deployment>-<build>. Adding a version means adding it here, in wrangler.jsonc,
	 * and in the containerBindings map.
	 */
	ENGINE_V1: DurableObjectNamespace<EngineContainer>;

	/**
	 * Shared secret our LiveKit agent presents to POST /egress, apart from INVOKER_TOKEN so
	 * neither caller can act as the other. Set with `wrangler secret put`.
	 */
	EGRESS_TOKEN: string;

	/**
	 * What Egress reaches (src/egress.ts): LiveKit's server (wss://) and its key pair, the Redis
	 * LiveKit hands recordings over, on the VPS behind TLS (host:port), and R2's S3 API, with an
	 * R2 API token's key pair (Object Read & Write on R2_BUCKET). The keys, the secret and the
	 * password are set with `wrangler secret put`.
	 */
	LIVEKIT_URL: string;
	LIVEKIT_API_KEY: string;
	LIVEKIT_API_SECRET: string;
	REDIS_ADDRESS: string;
	REDIS_PASSWORD: string;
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
