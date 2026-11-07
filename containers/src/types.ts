/** What this Worker is given, and the bodies its routes take. */
import { z } from "zod";

import type { EngineContainer } from "@/container";
import type { EgressContainer } from "@/egress";

/** This Worker's settings, its secrets (set with `wrangler secret put`) and its containers' bindings. */
export interface Env {
	/** What Temporal's Worker Controller (its cloudflare-container compute provider) presents. */
	WORKER_CONTROLLER_TOKEN: string;

	/** Temporal's gRPC API, which the engine's workers poll. */
	TEMPORAL_ADDRESS: string;
	/** Temporal's HTTP API, for the job workflow starting its applications'. */
	TEMPORAL_HTTP_URL: string;
	/** The JWT the engine presents to Temporal (scripts/src/temporal-token.ts). */
	TEMPORAL_API_KEY: string;

	/** The account of D1, R2 and Workers AI, passed on to the engine (engine/src/config.ts). */
	CLOUDFLARE_ACCOUNT_ID: string;
	/** The D1 database the engine queries. */
	D1_DATABASE_ID: string;
	/** The bucket the engine reads and writes, its payload codec's included. */
	R2_BUCKET: string;
	/** The engine's token for Cloudflare's REST API. */
	CLOUDFLARE_API_TOKEN: string;
	/** The engine's token for Apify. */
	APIFY_TOKEN: string;
	/** The engine's token for GitHub. */
	GITHUB_TOKEN: string;
	/** The engine's key for Claude, reached through the Batch API, as ANTHROPIC_MODE is left unset. */
	ANTHROPIC_API_KEY: string;

	/** The web app's origin, which the agent links its jobs on. */
	APP_URL: string;
	/** Clerk's secret key, web's, for applicants' names. */
	CLERK_SECRET_KEY: string;
	/** Web's live stream of the agent's sessions. */
	STREAM_URL: string;
	/** The secret web shares with the engine, to publish to that stream. */
	STREAM_SECRET: string;

	/**
	 * One binding per live Worker Deployment Version, named UPPER_SNAKE of
	 * <deployment>-<build>. Adding a version means adding it here, in wrangler.jsonc,
	 * and in the containerBindings map.
	 */
	ENGINE_V1: DurableObjectNamespace<EngineContainer>;
	/** The engine-media worker's version of the same build. */
	ENGINE_MEDIA_V1: DurableObjectNamespace<EngineContainer>;

	/** What our LiveKit agent presents to POST /egress, so neither caller can act as the other. */
	EGRESS_TOKEN: string;

	/** LiveKit's server, which Egress records (src/egress.ts). */
	LIVEKIT_URL: string;
	/** LiveKit's key. */
	LIVEKIT_API_KEY: string;
	/** LiveKit's secret. */
	LIVEKIT_API_SECRET: string;
	/** The Redis LiveKit hands recordings over, host:port. */
	REDIS_ADDRESS: string;
	/** That Redis's password. */
	REDIS_PASSWORD: string;
	/** "true" when that Redis is behind TLS, as on the VPS. */
	REDIS_TLS: string;
	/** The bucket's S3 API: R2's in production, r2dev's locally. */
	R2_S3_ENDPOINT: string;
	/** An R2 API token's key, with Object Read & Write on R2_BUCKET. */
	R2_ACCESS_KEY_ID: string;
	/** That token's secret. */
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
		/** The Temporal namespace. */
		namespace: z.string().min(1),
		/** The Worker Deployment: engine or engine-media. */
		deployment: z.string().min(1),
		/** The build: v1. */
		build_id: z.string().min(1),
		/**
		 * Durable Objects are singletons per ID, so the pool is the only source of
		 * horizontal scale. The provider clamps this too, but never trust the wire.
		 */
		pool_size: z.int().min(1).max(64).default(1),
		/** Whether to only check that the class exists, starting nothing. */
		validate: z.boolean().default(false),
	})
	.transform(({ build_id, pool_size, ...rest }) => ({
		...rest,
		buildId: build_id,
		poolSize: pool_size,
	}));

/** See invokeRequestSchema. */
export type InvokeRequest = z.infer<typeof invokeRequestSchema>;
