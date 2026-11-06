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

		await this.start({
			envVars: {
				TEMPORAL_ADDRESS: this.env.TEMPORAL_ADDRESS,
				TEMPORAL_HTTP_URL: this.env.TEMPORAL_HTTP_URL,
				TEMPORAL_API_KEY: this.env.TEMPORAL_API_KEY,
				CLOUDFLARE_ACCOUNT_ID: this.env.CLOUDFLARE_ACCOUNT_ID,
				D1_DATABASE_ID: this.env.D1_DATABASE_ID,
				R2_BUCKET: this.env.R2_BUCKET,
				CLOUDFLARE_API_TOKEN: this.env.CLOUDFLARE_API_TOKEN,
				APIFY_TOKEN: this.env.APIFY_TOKEN,
				GITHUB_TOKEN: this.env.GITHUB_TOKEN,
				ANTHROPIC_API_KEY: this.env.ANTHROPIC_API_KEY,
				APP_URL: this.env.APP_URL,
				CLERK_SECRET_KEY: this.env.CLERK_SECRET_KEY,
				STREAM_URL: this.env.STREAM_URL,
				STREAM_SECRET: this.env.STREAM_SECRET,
				// What the engine reads the interviews' rooms and recordings from.
				LIVEKIT_URL: this.env.LIVEKIT_URL,
				LIVEKIT_API_KEY: this.env.LIVEKIT_API_KEY,
				LIVEKIT_API_SECRET: this.env.LIVEKIT_API_SECRET,
				// The payload codec's bucket, over R2's S3 API, and its Redis cache: Egress's own.
				R2_S3_ENDPOINT: this.env.R2_S3_ENDPOINT,
				R2_ACCESS_KEY_ID: this.env.R2_ACCESS_KEY_ID,
				R2_SECRET_ACCESS_KEY: this.env.R2_SECRET_ACCESS_KEY,
				REDIS_URL: redisUrl(this.env),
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
 * The engine's Redis as a URL, from the address, password and TLS flag Egress takes apart:
 *   redis.example.com:6380, "s3cret", "true" → rediss://:s3cret@redis.example.com:6380
 */
export function redisUrl({
	REDIS_ADDRESS,
	REDIS_PASSWORD,
	REDIS_TLS,
}: Pick<Env, "REDIS_ADDRESS" | "REDIS_PASSWORD" | "REDIS_TLS">): string {
	const scheme = REDIS_TLS === "true" ? "rediss" : "redis";
	return `${scheme}://:${encodeURIComponent(REDIS_PASSWORD)}@${REDIS_ADDRESS}`;
}

/**
 * One subclass per live Worker Deployment Version. Cloudflare binds an image to a
 * class name, so each build ID needs its own class, binding and migration entry in
 * wrangler.jsonc. Retire a class only once its Pinned workflows have drained.
 */
export class EngineV1 extends EngineContainer {}

/** The same image as EngineV1, running the media worker instead of the image's own command. */
export class MediaV1 extends EngineContainer {
	/** The command the container runs, from the image's working directory, engine/. */
	entrypoint = ["node", "dist/media.js"];
}
