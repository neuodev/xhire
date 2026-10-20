import { VAULT_ACTIONS, VAULT_ENVS, type VaultFilter } from "@xhire/db/schemas";
import { z } from "zod";

/**
 * The log page's URL query (/admin/vault/log?env=local&action=pull&page=2), both ways. Plain, not
 * "use client", so the page, its paging links and its filters all read it.
 */

/**
 * What the log page reads from its URL: anything else there (a typo, an old link) is every
 * environment, every action, the first page.
 *   ?env=local&page=2  → { env: "local", action: null, page: 2 }
 *   ?env=prod&page=0   → { env: null, action: null, page: 1 }
 */
export const LogQuerySchema = z.object({
	env: z.enum(VAULT_ENVS).nullable().catch(null).default(null),
	action: z.enum(VAULT_ACTIONS).nullable().catch(null).default(null),
	page: z.coerce.number().int().positive().catch(1).default(1),
});

/**
 * The filter as the log's query: only what it narrows to.
 *   { env: "local", action: null } → { env: "local" }
 */
export function queryOf(filter: VaultFilter): Record<string, string> {
	const query: Record<string, string> = {};
	if (filter.env !== null) query.env = filter.env;
	if (filter.action !== null) query.action = filter.action;
	return query;
}
