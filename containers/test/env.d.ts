/**
 * What `env` and `exports` from `cloudflare:workers` hold in the tests: the Worker's own Env
 * (src/types.ts), bound in vitest.config.ts, and the entrypoints src/index.ts exports.
 */
import type * as worker from "@/index";
import type { Env as WorkerEnv } from "@/types";

declare global {
	namespace Cloudflare {
		/** The Worker's Env, as vitest.config.ts binds it. */
		interface Env extends WorkerEnv {}

		/** The Worker's module, whose entrypoints `exports` reaches: `exports.VoiceAgentSeats`. */
		interface GlobalProps {
			mainModule: typeof worker;
		}
	}
}
