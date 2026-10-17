import { z } from "zod";

import type { EngineContainer } from "@/container";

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
}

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
