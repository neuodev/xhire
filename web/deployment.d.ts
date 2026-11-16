/**
 * The deployment worker.ts binds each request to (src/deployment/bindings.ts), beside the bindings
 * wrangler types in cloudflare-env.d.ts. Not set under `next dev`, which runs without worker.ts and
 * serves main alone (src/deployment/current.ts).
 */
interface CloudflareEnv {
	DEPLOYMENT?: import("@xhire/common").Deployment;
}
