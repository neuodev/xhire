import { Container } from "@cloudflare/containers";

import type { Env } from "@/types";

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
		const { status } = await this.getState();
		if (status === "running" || status === "healthy") {
			return;
		}

		await this.start({
			envVars: {
				TEMPORAL_ADDRESS: this.env.TEMPORAL_ADDRESS,
				TEMPORAL_API_KEY: this.env.TEMPORAL_API_KEY,
				CLOUDFLARE_ACCOUNT_ID: this.env.CLOUDFLARE_ACCOUNT_ID,
				D1_DATABASE_ID: this.env.D1_DATABASE_ID,
				R2_BUCKET: this.env.R2_BUCKET,
				CLOUDFLARE_API_TOKEN: this.env.CLOUDFLARE_API_TOKEN,
				APIFY_TOKEN: this.env.APIFY_TOKEN,
				GITHUB_TOKEN: this.env.GITHUB_TOKEN,
				ANTHROPIC_API_KEY: this.env.ANTHROPIC_API_KEY,
			},
		});
	}

	override onError(error: unknown): unknown {
		console.error("container failed to start", error);
		return error;
	}
}

/**
 * One subclass per live Worker Deployment Version. Cloudflare binds an image to a
 * class name, so each build ID needs its own class, binding and migration entry in
 * wrangler.jsonc. Retire a class only once its Pinned workflows have drained.
 */
export class EngineV1 extends EngineContainer {}
