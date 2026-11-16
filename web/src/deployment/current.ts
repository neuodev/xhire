/**
 * The deployment the request being answered is for, as worker.ts bound it (bindings.ts), which
 * decides where links point and which deployment's workflows web reaches.
 */
import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { Deployment } from "@xhire/common";

/**
 * The request's deployment, from its bindings (DEPLOYMENT); main under `next dev`, which runs
 * without worker.ts, so binds none, and serves main alone:
 *   a request to https://p.xhire.net → preview
 *   a request to https://xhire.net   → main
 *   `next dev`, DEPLOYMENT unset      → main
 */
export function readCurrentDeployment(): Deployment {
	const bound = getCloudflareContext().env.DEPLOYMENT;
	if (bound === undefined) return "main";
	return bound;
}
