/**
 * One Worker serves both deployments (@xhire/common, DEPLOYMENTS): worker.ts hands Next, and the
 * agent's stream, the bindings of the deployment each request is for, so every module reading
 * BUCKET or Next's cache through getCloudflareContext reaches that deployment's without knowing
 * there is another. The database is picked where @xhire/db reads it (src/server/workers.ts).
 */
import { findDeploymentByOrigin, readOrigin } from "@xhire/common";

/**
 * Web's bindings for the deployment the request is for, by its origin (findDeploymentByOrigin), with
 * DEPLOYMENT saying which (current.ts reads it): main's as wrangler.jsonc names them; preview's
 * with its own files and cached pages in place of main's. Everything else (the tag cache, the
 * public bucket, the stream's sessions, the voice agents) both share.
 *   https://xhire.net/r/jobs   → env as it is, DEPLOYMENT main
 *   https://p.xhire.net/r/jobs → BUCKET = PREVIEW_BUCKET,
 *                                NEXT_INC_CACHE_R2_BUCKET = PREVIEW_NEXT_INC_CACHE_R2_BUCKET,
 *                                DEPLOYMENT preview
 */
export function bindDeployment(request: Request, env: CloudflareEnv): CloudflareEnv {
	const deployment = findDeploymentByOrigin(readOrigin(request));
	if (deployment === "main") return { ...env, DEPLOYMENT: deployment };
	return {
		...env,
		DEPLOYMENT: deployment,
		BUCKET: env.PREVIEW_BUCKET,
		NEXT_INC_CACHE_R2_BUCKET: env.PREVIEW_NEXT_INC_CACHE_R2_BUCKET,
	};
}
