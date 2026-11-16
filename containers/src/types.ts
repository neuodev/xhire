/** What this Worker is given, and the bodies its routes take. */
import { z } from "zod";

import type { EngineContainer } from "@/container";
import type { EgressContainer } from "@/egress";
import type { VoiceAgentContainer } from "@/voice/container";
import type { VoiceAgentPool } from "@/voice/pool";

/**
 * This Worker's secrets (set with `wrangler secret put`, locally .dev.vars) and its containers'
 * bindings. Where every service is, and the account, database and bucket, are not settings:
 * @xhire/common's hosts and CLOUDFLARE.
 */
export interface Env {
	/** What Temporal's Worker Controller (its cloudflare-container compute provider) presents. */
	WORKER_CONTROLLER_TOKEN: string;

	/** The JWT the engine presents to Temporal (scripts/src/temporal/token.ts). */
	TEMPORAL_API_KEY: string;

	/** The engine's token for Cloudflare's REST API: D1, Workers AI and Email Sending. */
	CLOUDFLARE_API_TOKEN: string;
	/** The engine's token for Apify. */
	APIFY_TOKEN: string;
	/** The engine's token for GitHub. */
	GITHUB_TOKEN: string;
	/** The engine's key for Claude, reached through the Batch API, as ANTHROPIC_MODE is left unset. */
	ANTHROPIC_API_KEY: string;

	/** Clerk's secret key, web's, for applicants' names. */
	CLERK_SECRET_KEY: string;
	/** The secret web shares with the engine, to publish to web's live stream of the agent's sessions. */
	STREAM_SECRET: string;

	/**
	 * One binding per live Worker Deployment Version, named UPPER_SNAKE of
	 * <deployment>-<build>: engine-main and v1 → ENGINE_MAIN_V1. Adding a version means adding it
	 * here, in wrangler.jsonc, and in the containerBindings map.
	 */
	ENGINE_MAIN_V1: DurableObjectNamespace<EngineContainer>;
	/** The engine-media worker's version of the same build. */
	ENGINE_MEDIA_V1: DurableObjectNamespace<EngineContainer>;
	/** Build v2's main worker. */
	ENGINE_MAIN_V2: DurableObjectNamespace<EngineContainer>;
	/** Build v2's engine-media worker. */
	ENGINE_MEDIA_V2: DurableObjectNamespace<EngineContainer>;
	/** Build v3's main worker. */
	ENGINE_MAIN_V3: DurableObjectNamespace<EngineContainer>;
	/** Build v3's engine-media worker. */
	ENGINE_MEDIA_V3: DurableObjectNamespace<EngineContainer>;

	/** What our LiveKit agent presents to POST /egress, so neither caller can act as the other. */
	EGRESS_TOKEN: string;

	/** LiveKit's key, which Egress and the engine sign with. */
	LIVEKIT_API_KEY: string;
	/** LiveKit's secret. */
	LIVEKIT_API_SECRET: string;
	/** The password of the Redis LiveKit hands recordings over, and the engine caches in; empty locally. */
	REDIS_PASSWORD: string;
	/** An R2 API token's key, with Object Read & Write on the `xhire` bucket. */
	R2_ACCESS_KEY_ID: string;
	/** That token's secret. */
	R2_SECRET_ACCESS_KEY: string;

	/** One Egress container per interview, named by its LiveKit room. */
	EGRESS: DurableObjectNamespace<EgressContainer>;

	/**
	 * Our voice agent's keys, passed on to its containers (voice/container.ts) beside LiveKit's, R2's, Temporal's,
	 * Cloudflare's, Claude's and EGRESS_TOKEN above: ElevenLabs', OpenAI's, the Gemini API's,
	 * Vertex AI's, and the AI Gateway's token for the open-weight LLMs on Workers AI.
	 */
	ELEVEN_API_KEY: string;
	OPENAI_API_KEY: string;
	GEMINI_API_KEY: string;
	VERTEX_API_KEY: string;
	AI_GATEWAY_TOKEN: string;

	/**
	 * The voice agent containers, voice-agent-0 to voice-agent-19, each holding up to
	 * CALLS_PER_CONTAINER calls.
	 */
	VOICE_AGENTS: DurableObjectNamespace<VoiceAgentContainer>;
	/** The one pool that seats calls on them, named "pool" (voice/pool.ts). */
	VOICE_AGENT_POOL: DurableObjectNamespace<VoiceAgentPool>;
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
		/** The Worker Deployment: engine-main or engine-media. */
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
