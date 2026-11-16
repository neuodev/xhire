/**
 * The engine's containers: each runs one of its Temporal workers, started when Temporal's Worker
 * Controller asks this Worker for one (src/index.ts). The engine knows where every service is by
 * itself (its image sets NODE_ENV=production, @xhire/common's hosts.ts), so the container is only
 * given its secrets.
 */
import { Container } from "@cloudflare/containers";

import type { Env } from "@/types";

/** A container of the engine's image, running one of its Temporal workers. */
export class EngineContainer extends Container<Env> {
	/**
	 * The engine long-polls Temporal instead of serving HTTP, so nothing ever sends it a
	 * request and sleepAfter's timer is never renewed: this is the container's lifetime.
	 * Cloudflare then sends SIGTERM, the engine drains in-flight tasks and exits, and the
	 * Worker Controller wakes a fresh one if tasks are still backing up.
	 */
	sleepAfter = "15m";

	/**
	 * Called over RPC by this Worker's fetch handler. Returns as soon as the start is accepted: the
	 * compute provider treats a 2xx as "invocation accepted", not "engine running",
	 * so blocking on the cold start would only burn the WCI's activity budget.
	 *
	 * The namespace, task queue and deployment are fixed in the engine's code, and the
	 * build ID is baked into its image (engine/build.json), which this class pins.
	 */
	async startEngine(): Promise<void> {
		/** A container already up has nothing to start. */
		const { status } = await this.getState();
		if (status === "running" || status === "healthy") {
			return;
		}

		/** Its secrets, each the engine's own name for it (engine/src/config.ts). */
		await this.start({
			envVars: {
				TEMPORAL_API_KEY: this.env.TEMPORAL_API_KEY,
				CLOUDFLARE_API_TOKEN: this.env.CLOUDFLARE_API_TOKEN,
				APIFY_TOKEN: this.env.APIFY_TOKEN,
				GITHUB_TOKEN: this.env.GITHUB_TOKEN,
				ANTHROPIC_API_KEY: this.env.ANTHROPIC_API_KEY,
				CLERK_SECRET_KEY: this.env.CLERK_SECRET_KEY,
				STREAM_SECRET: this.env.STREAM_SECRET,
				// What the engine reads the interviews' rooms and recordings with.
				LIVEKIT_API_KEY: this.env.LIVEKIT_API_KEY,
				LIVEKIT_API_SECRET: this.env.LIVEKIT_API_SECRET,
				// The payload codec's bucket, over R2's S3 API, and its Redis cache: Egress's own.
				R2_ACCESS_KEY_ID: this.env.R2_ACCESS_KEY_ID,
				R2_SECRET_ACCESS_KEY: this.env.R2_SECRET_ACCESS_KEY,
				REDIS_PASSWORD: this.env.REDIS_PASSWORD,
			},
		});
	}

	/** Logs a container that would not start, and passes the error on. */
	override onError(error: unknown): unknown {
		console.error("container failed to start", error);
		return error;
	}
}

/**
 * One subclass per live Worker Deployment Version. Cloudflare binds an image to a
 * class name, so each build ID needs its own class, binding and migration entry in
 * wrangler.jsonc. Retire a class only once its Pinned workflows have drained. The engine's main
 * worker, running the workflows, from its image engine-main:v1.
 */
export class EngineMainV1 extends EngineContainer {}

/** The same build's engine-media worker, from its own image (engine-media:v1), with ffmpeg. */
export class EngineMediaV1 extends EngineContainer {}

/** Build v2's main worker, from engine-main:v2: its video activities go to the media queue. */
export class EngineMainV2 extends EngineContainer {}

/** Build v2's engine-media worker, from engine-media:v2, polling the media queue. */
export class EngineMediaV2 extends EngineContainer {}

/**
 * Build v3's main worker, from engine-main:v3: its activities work on the main or the preview
 * deployment's data, as their workflow's id says.
 */
export class EngineMainV3 extends EngineContainer {}

/** Build v3's engine-media worker, from engine-media:v3, polling the media queue. */
export class EngineMediaV3 extends EngineContainer {}
