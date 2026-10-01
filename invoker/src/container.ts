import { Container } from "@cloudflare/containers";

import type { EngineStartConfig, Env } from "@/types";

export class EngineContainer extends Container<Env> {
	// The engine long-polls Temporal instead of serving HTTP, so nothing ever sends it
	// a request and sleepAfter's timer is never renewed. It must therefore sit above
	// the engine's own ENGINE_MAX_LIFETIME (9m) or Cloudflare would stop a container
	// that is busy processing tasks. This is a backstop for a wedged process only;
	// the engine is expected to exit on its own first.
	sleepAfter = "15m";

	// Called over RPC by the invoker. Returns as soon as the start is accepted: the
	// compute provider treats a 2xx as "invocation accepted", not "engine running",
	// so blocking on the 1-3s cold start would only burn the WCI's activity budget.
	async startEngine(config: EngineStartConfig): Promise<void> {
		const { status } = await this.getState();
		if (status === "running" || status === "healthy") {
			return;
		}

		await this.start({
			envVars: {
				TEMPORAL_ADDRESS: this.env.TEMPORAL_ADDRESS,
				TEMPORAL_NAMESPACE: config.namespace,
				TEMPORAL_TASK_QUEUE: this.env.TEMPORAL_TASK_QUEUE,
				// Must match the Worker Deployment Version the WCI invoked us for, or
				// the worker polls a version nobody is dispatching tasks to.
				TEMPORAL_DEPLOYMENT_NAME: config.deployment,
				TEMPORAL_BUILD_ID: config.buildId,
				TEMPORAL_API_KEY: this.env.TEMPORAL_API_KEY,
			},
		});
	}

	override onError(error: unknown): unknown {
		console.error("container failed to start", error);
		return error;
	}
}

// One subclass per live Worker Deployment Version. Cloudflare binds an image to a
// class name, so each build ID needs its own class, binding and migration entry in
// wrangler.jsonc. Retire a class only once its Pinned workflows have drained.
export class EngineV1 extends EngineContainer {}
