import { getCloudflareContext } from "@opennextjs/cloudflare";

import { readCurrentDeployment } from "@/deployment/current";

/**
 * Stands in for `cloudflare:workers` (see next.config.ts), which only exists inside workerd:
 * `next dev` runs the server in Node. Packages such as @xhire/db read their bindings from its
 * `env`; here each one comes from the request's context instead, in dev and in production.
 */
export const env = {
	/**
	 * The database of the request's deployment (wrangler.jsonc's MAIN_DB or PREVIEW_DB), the one
	 * @xhire/db queries:
	 *   a request to https://xhire.net   → MAIN_DB, D1 xhire
	 *   a request to https://p.xhire.net → PREVIEW_DB, D1 xhire-preview
	 *   `next dev`                       → MAIN_DB, its local copy
	 */
	get DB(): D1Database {
		const bindings = getCloudflareContext().env;
		if (readCurrentDeployment() === "preview") return bindings.PREVIEW_DB;
		return bindings.MAIN_DB;
	},
};
