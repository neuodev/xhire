import { bindDeployment } from "@/deployment/bindings";
import { stream } from "@/stream";
import next from "./.open-next/worker.js";

export { Session } from "@/stream/session";

/**
 * Web's Worker (wrangler.jsonc, main), for both deployments, xhire.net and p.xhire.net: each
 * request gets its deployment's bindings first (src/deployment/bindings.ts), then the agent's live
 * stream (src/stream) answers /streams/…, and Next, as OpenNext builds it, everything else. Locally
 * `next dev` serves Next and the explorer (scripts/explorer.ts) the stream.
 */
export default {
	fetch: (request, env, context) => {
		const bound = bindDeployment(request, env);
		return stream(request, bound) ?? next.fetch(request, bound, context);
	},
} satisfies ExportedHandler<CloudflareEnv>;
