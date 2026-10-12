import { getCloudflareContext } from "@opennextjs/cloudflare";

/**
 * Stands in for `cloudflare:workers` (see next.config.ts), which only exists inside workerd:
 * `next dev` runs the server in Node. Packages such as @xhire/db read their bindings from its
 * `env`; here each one comes from the request's context instead, in dev and in production.
 */
export const env = {
	get DB(): D1Database {
		return getCloudflareContext().env.DB;
	},
};
