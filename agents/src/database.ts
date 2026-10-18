import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { once } from "@xhire/common";
import { type Database, local, models, remote, setDb } from "@xhire/db/node";

import { config } from "@/config";

/**
 * Where the models' queries run, as the engine's: D1 over its REST API in production, or the web's
 * local SQLite file in development, so `pnpm agents dev` and `pnpm web dev` share their data. A
 * relative D1_FILE is resolved from agents/. Made at the first query, so the worker starts without
 * its settings, and only a task fails without them.
 */
const database = once((): Database => {
	const settings = config.database();
	if (settings.kind === "local") {
		const file = fileURLToPath(new URL(settings.file, new URL("../", import.meta.url)));
		return local(new DatabaseSync(file));
	}
	const { accountId, token } = config.cloudflare();
	return remote({ accountId, databaseId: settings.databaseId, token });
});

setDb(database);

/** Every model, over the database above: import them from here, so it is always plugged in. */
export { models };
