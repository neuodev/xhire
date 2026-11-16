import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { DATABASE_BY_DEPLOYMENT, type Deployment, isDev, once } from "@xhire/common";
import { type Database, local, models, remote, setDb } from "@xhire/db/node";

import { config } from "@/config";

/**
 * Plugs in where the models' queries run, as the engine's: in production the D1 database of the
 * call's deployment (DATABASE_BY_DEPLOYMENT) over its REST API, which main.ts connects as the call
 * starts, from its metadata; in development the web's local SQLite file, so `pnpm agents dev` and
 * `pnpm web dev` share their data. Made at the first query, so the worker starts without its
 * settings, and only a task fails without them.
 *   production, a preview call → D1 xhire-preview (ed9c7543-…)
 *   production, a main call    → D1 xhire (2d45adc9-…)
 *   development                → ../web/.wrangler/state/v3/d1/…/<hash>.sqlite
 */
export function connectDb(deployment: Deployment): void {
	setDb(once(() => openDatabase(deployment)));
}

/**
 * The database a call's queries run on, by the environment (config.database): a relative D1_FILE
 * is resolved from agents/.
 */
function openDatabase(deployment: Deployment): Database {
	const settings = config.database();
	if (settings.kind === "local") {
		const file = fileURLToPath(new URL(settings.file, new URL("../", import.meta.url)));
		return local(new DatabaseSync(file));
	}
	const { accountId, token } = config.cloudflare();
	return remote({ accountId, databaseId: DATABASE_BY_DEPLOYMENT[deployment], token });
}

/**
 * The local stack is main alone, with one database for every call, so it is plugged in at once,
 * for the scripts and tests that query without a call; production waits for a call's deployment,
 * and a query before it fails rather than reach the wrong one.
 */
if (isDev()) connectDb("main");

/** Every model, over the database above: import them from here. */
export { models };
