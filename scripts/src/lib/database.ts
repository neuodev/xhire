/**
 * The D1 databases the scripts index into: the local one `pnpm web dev` uses, or production's
 * over D1's REST API.
 */

import path from "node:path";
import { safeAsync } from "@xhire/common";
import { type Database, remote, setDb } from "@xhire/db/node";
import { getPlatformProxy } from "wrangler";
import { z } from "zod";

import { accountId, databaseId } from "@/lib/cloudflare";
import { settings } from "@/lib/env";
import { ROOT } from "@/lib/root";

/** The most text, in bytes, one batch sends to D1: 5 MB. */
const MAX_BATCH_BYTES = 5 * 1024 * 1024;

/** The API token production's database is reached with (D1: Edit), from scripts/.env. */
const TokenSchema = z.strictObject({ token: z.string().min(1) });

/**
 * Plugs in production's database, or the local one; returns what closes it. Production's is
 * reached over D1's REST API, at the account and database the wrangler configs name
 * (lib/cloudflare.ts); the local one through wrangler, from the files `pnpm web dev` keeps.
 */
async function connect(production: boolean): Promise<() => Promise<void>> {
	if (production) {
		const { token } = settings(TokenSchema, () => ({ token: process.env.CLOUDFLARE_API_TOKEN }));
		const database = remote({ accountId: accountId(), token, databaseId: databaseId() });
		setDb(() => database);
		return async () => {};
	}
	const { env, dispose } = await getPlatformProxy<{ DB: Database }>({
		configPath: path.join(ROOT, "web/wrangler.jsonc"),
		persist: { path: path.join(ROOT, "web/.wrangler/state/v3") },
		envFiles: [],
	});
	setDb(() => env.DB);
	return dispose;
}

/**
 * The rows in batches of about MAX_BATCH_BYTES each, in order, so no request to D1 carries
 * every row at once. A row larger than the limit is a batch of its own: with a 5 MB limit, rows
 * of 3, 3 and 1 MB are batched as [3], [3, 1].
 */
function batches<T>(rows: readonly T[]): T[][] {
	return rows.reduce<{ batches: T[][]; bytes: number }>(
		({ batches, bytes }, row) => {
			const size = Buffer.byteLength(JSON.stringify(row));
			const last = batches.at(-1);
			if (last === undefined || bytes + size > MAX_BATCH_BYTES)
				return { batches: [...batches, [row]], bytes: size };
			last.push(row);
			return { batches, bytes: bytes + size };
		},
		{ batches: [], bytes: 0 },
	).batches;
}

/**
 * Writes the rows to production's database, or the local one, in batches. Each batch is all or
 * nothing; a run that fails partway leaves the batches before it written. The database is
 * closed either way.
 */
export async function writeInBatches<T>({
	rows,
	write,
	production,
}: {
	rows: readonly T[];
	/** Writes one batch, e.g. an upsert. */
	write: (batch: T[]) => Promise<void>;
	production: boolean;
}): Promise<void> {
	const close = await connect(production);
	const written = await safeAsync(async () => {
		for (const batch of batches(rows)) await write(batch);
	});
	await close();
	written.unwrap();
}
