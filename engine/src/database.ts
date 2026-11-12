import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { local, remote, setDb } from "@xhire/db/node";

import { config } from "@/config";

/**
 * Plugs in where the models' queries run, once, as the worker starts: D1 over its REST API
 * in production, or the web's local SQLite file in development, so `pnpm engine dev` and
 * `pnpm web dev` share their data (config.database). A relative D1_FILE is resolved from engine/:
 *   ../web/.wrangler/state/v3/d1/…/9f3c….sqlite → <repository>/web/.wrangler/state/v3/d1/…/9f3c….sqlite
 */
export function connectDb(): void {
	const settings = config.database();
	if (settings.kind === "local") {
		const file = fileURLToPath(new URL(settings.file, new URL("../", import.meta.url)));
		const database = local(new DatabaseSync(file));
		setDb(() => database);
		return;
	}
	const { accountId, token } = config.cloudflare();
	const database = remote({ accountId, databaseId: settings.databaseId, token });
	setDb(() => database);
}
