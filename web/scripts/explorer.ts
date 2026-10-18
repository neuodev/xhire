/**
 * The Worker `pnpm web explorer` runs, so that `wrangler dev` serves Cloudflare's Local
 * Explorer: a UI over web's local D1 database and R2 bucket, at
 * http://localhost:8787/cdn-cgi/local/explorer. Turbo starts it alongside `pnpm web dev`
 * (turbo.json, `with`).
 *
 * `next dev` reaches the local bindings without a wrangler server, so nothing else serves the
 * explorer. This Worker stands in for the Next.js build, which `wrangler dev` would otherwise
 * need; it binds what wrangler.jsonc binds, over the same local state (.wrangler/state). Its
 * own answer is never used.
 */
export default {
	fetch: () => new Response("The Local Explorer is at /cdn-cgi/local/explorer", { status: 404 }),
} satisfies ExportedHandler<CloudflareEnv>;
