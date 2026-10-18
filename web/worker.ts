import { stream } from "@/stream";
import next from "./.open-next/worker.js";

export { Session } from "@/stream/session";

/**
 * Web's Worker (wrangler.jsonc, main): the agent's live stream (src/stream) at /streams/…, and
 * Next, as OpenNext builds it, for everything else. Locally `next dev` serves Next and the
 * explorer (scripts/explorer.ts) the stream.
 */
export default {
	fetch: (request, env, context) => stream(request, env) ?? next.fetch(request, env, context),
} satisfies ExportedHandler<CloudflareEnv>;
