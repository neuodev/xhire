/**
 * The Worker `opennextjs-cloudflare build` writes (.open-next/worker.js), which worker.ts hands
 * every request that is not the agent's stream. It exists only after a build, so its type is
 * stated here: a fetch handler over web's bindings.
 */
declare module "*/.open-next/worker.js" {
	const next: { fetch: ExportedHandlerFetchHandler<CloudflareEnv> };
	export default next;
}
