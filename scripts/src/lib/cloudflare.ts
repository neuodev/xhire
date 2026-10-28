/**
 * Production's Cloudflare ids, read from web's wrangler.jsonc rather than from scripts/.env: the
 * account it deploys to, and the D1 database its DB binding names.
 */

import path from "node:path";
import { unstable_readConfig } from "wrangler";
import { z } from "zod";

import { ROOT } from "@/lib/root";

/** Web's wrangler config. */
export const WEB_CONFIG = path.join(ROOT, "web/wrangler.jsonc");

/** The binding web reaches our database through. */
const DATABASE_BINDING = "DB";

/** Web's D1 bindings; z.object, as each carries more than we read (its name, migrations, …). */
const DatabasesSchema = z.array(
	z.object({ binding: z.string(), database_id: z.string().min(1).optional() }),
);

/** Web's wrangler config, parsed as wrangler parses it, without its warnings. */
function webConfig() {
	return unstable_readConfig({ config: WEB_CONFIG }, { hideWarnings: true });
}

/** Production's Cloudflare account, e.g. 71ff617a…; throws when web's config names none. */
export function accountId(): string {
	const { account_id } = webConfig();
	if (account_id === undefined) throw new Error(`${WEB_CONFIG} names no account_id`);
	return account_id;
}

/** Production's D1 database, e.g. 2d45adc9-…; throws when web's DB binding has no id. */
export function databaseId(): string {
	const databases = DatabasesSchema.parse(webConfig().d1_databases);
	const id = databases.find(({ binding }) => binding === DATABASE_BINDING)?.database_id;
	if (id === undefined) throw new Error(`${WEB_CONFIG}'s ${DATABASE_BINDING} names no database_id`);
	return id;
}
