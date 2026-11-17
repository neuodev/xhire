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
	 * build ID is baked into its image (engine/package.json's version), which this class pins.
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
 * One subclass per live Worker Deployment Version, named for its deployment and its build, the
 * engine's semver version, with underscores for dots: engine-main 1.0.1 → EngineMain_1_0_1.
 * Cloudflare binds an image to a class name, so each build needs its own class, binding and
 * migration entry in wrangler.jsonc. Retire a class only once its pinned workflows have drained
 * (`pnpm scripts prune:images` says when). Build 1.0.1's main worker, running the workflows, from
 * engine-main:1.0.1: it records an analysis's every request to a model, however many.
 */
export class EngineMain_1_0_1 extends EngineContainer {}

/** Build 1.0.1's engine-media worker, from engine-media:1.0.1, with ffmpeg, polling the media queue. */
export class EngineMedia_1_0_1 extends EngineContainer {}

/**
 * Build 1.0.2's main worker, from engine-main:1.0.2: it asks Claude at once for the preview
 * deployment, never in a batch.
 */
export class EngineMain_1_0_2 extends EngineContainer {}

/** Build 1.0.2's engine-media worker, from engine-media:1.0.2, polling the media queue. */
export class EngineMedia_1_0_2 extends EngineContainer {}
