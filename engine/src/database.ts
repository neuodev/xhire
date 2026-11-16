import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { DATABASE_BY_DEPLOYMENT } from "@xhire/common";
import { local, remote, setDb } from "@xhire/db/node";

import { config } from "@/config";
import { readCurrentDeployment } from "@/deployment";

/**
 * Plugs in where the models' queries run, once, as the worker starts: D1 over its REST API
 * in production, each query on the running activity's deployment's database (deployment.ts), or
 * the web's local SQLite file in development, so `pnpm engine dev` and `pnpm web dev` share their
 * data (config.database).
 */
export function connectDb(): void {
	const settings = config.database();
	if (settings.kind === "local") {
		connectLocal(settings.file);
		return;
	}
	connectRemote();
}

/**
 * The local SQLite file, D1_FILE, a relative one resolved from engine/:
 *   ../web/.wrangler/state/v3/d1/…/9f3c….sqlite → <repository>/web/.wrangler/state/v3/d1/…/9f3c….sqlite
 */
function connectLocal(file: string): void {
	const path = fileURLToPath(new URL(file, new URL("../", import.meta.url)));
	const database = local(new DatabaseSync(path));
	setDb(() => database);
}

/**
 * D1 over its REST API, each query on the running activity's deployment's database, its client
 * made as the query runs: a client holds only where to send, and each query is one HTTPS request,
 * so there is no connection to open or keep:
 *   a query in an activity of preview:application-0b6f… → D1 xhire-preview (ed9c7543-…)
 *   a query in an activity of main:job-7c9e…            → D1 xhire (2d45adc9-…)
 */
function connectRemote(): void {
	const { accountId, token } = config.cloudflare();
	setDb(() =>
		remote({ accountId, databaseId: DATABASE_BY_DEPLOYMENT[readCurrentDeployment()], token }),
	);
}
