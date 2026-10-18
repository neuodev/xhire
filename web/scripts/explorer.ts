import { stream } from "@/stream";

export { Session } from "@/stream/session";

/**
 * The Worker `pnpm web explorer` runs beside `next dev` (turbo.json, `with`), for what `next dev`
 * cannot serve:
 *
 * - Cloudflare's Local Explorer, a UI over web's local D1 database and R2 bucket, at
 *   http://localhost:8787/cdn-cgi/local/explorer;
 * - the agent's live stream (src/stream), at http://localhost:8787/streams/…, which the engine
 *   publishes to and the pages watch. Its secret comes from .env.development.local, as `next dev`
 *   reads it (package.json, --env-file).
 *
 * It stands in for worker.ts, which needs the Next.js build `wrangler dev` would otherwise want,
 * and binds what wrangler.jsonc binds, over the same local state (.wrangler/state). Any other
 * path is Next's, on `next dev`.
 */
export default {
	fetch: (request, env) =>
		stream(request, env) ?? new Response("Next is at http://localhost:3000", { status: 404 }),
} satisfies ExportedHandler<CloudflareEnv>;
