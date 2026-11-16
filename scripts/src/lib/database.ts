/**
 * The D1 databases the scripts index into: the local one `pnpm web dev` uses, or in production
 * each deployment's (main's and preview's) over D1's REST API, at the account and databases
 * @xhire/common names (hosts.ts, CLOUDFLARE, DATABASE_BY_DEPLOYMENT).
 */
import {
	CLOUDFLARE,
	DATABASE_BY_DEPLOYMENT,
	DEPLOYMENTS,
	type Deployment,
	safe,
} from "@xhire/common";
import { type Database, remote, setDb } from "@xhire/db/node";
import { groupBy, map, mapWithFeedback, pipe, values, zip } from "remeda";
import { getPlatformProxy } from "wrangler";
import { z } from "zod";

import { readSettings } from "@/lib/env";
import { mapInSequence } from "@/lib/sequence";
import { LOCAL_BINDINGS, WEB_CONFIG } from "@/lib/web";

/** The most text, in bytes, one batch sends to D1: 5 × 1,024 × 1,024 = 5,242,880 bytes, 5 MB. */
const MAX_BATCH_BYTES = 5 * 1024 * 1024;

/** The API token production's database is reached with (D1: Edit), from scripts/.env. */
const TokenSchema = z.strictObject({ token: z.string().min(1) });

/** Where a row falls as the rows are batched: its batch's number, and the bytes in it so far. */
type Place = { batch: number; bytes: number };

/**
 * The deployments whose databases a run writes, one after another: in production every one, as
 * both are released with the same data; locally main's alone, the only one this machine has:
 *   production → ["main", "preview"]
 *   local      → ["main"]
 */
export function listTargetDeployments(production: boolean): readonly Deployment[] {
	if (production) return DEPLOYMENTS;
	return ["main"];
}

/**
 * Plugs in a deployment's production database, or the local one; returns what closes it.
 * Production's is reached over D1's REST API with CLOUDFLARE_API_TOKEN; the local one, main's,
 * through wrangler, from the files `pnpm web dev` keeps:
 *   production, preview → D1 xhire-preview (ed9c7543-…)
 *   local               → web's MAIN_DB, from .wrangler/state
 */
async function connectDatabase({
	production,
	deployment,
}: {
	production: boolean;
	deployment: Deployment;
}): Promise<() => Promise<void>> {
	if (production) {
		const settings = readSettings(TokenSchema, () => ({ token: process.env.CLOUDFLARE_API_TOKEN }));
		const database = remote({
			accountId: CLOUDFLARE.account,
			token: settings.token,
			databaseId: DATABASE_BY_DEPLOYMENT[deployment],
		});
		setDb(() => database);
		return async () => {};
	}

	/** The local database, as wrangler serves web's MAIN_DB binding from its state. */
	const proxy = await getPlatformProxy<{ MAIN_DB: Database }>({
		configPath: WEB_CONFIG,
		persist: { path: LOCAL_BINDINGS },
		envFiles: [],
	});
	setDb(() => proxy.env.MAIN_DB);
	return proxy.dispose;
}

/**
 * Where the next row falls, after the one before it: in the same batch while the batch stays
 * within MAX_BATCH_BYTES, else first in a new one. An empty batch takes any row, so a row larger
 * than the limit is a batch of its own:
 *   { batch: 0, bytes: 3 MB }, a 1 MB row → { batch: 0, bytes: 4 MB }
 *   { batch: 0, bytes: 3 MB }, a 3 MB row → { batch: 1, bytes: 3 MB }, as 6 MB > 5 MB
 */
function placeRow(previous: Place, bytes: number): Place {
	const fits = previous.bytes === 0 || previous.bytes + bytes <= MAX_BATCH_BYTES;
	if (fits) return { batch: previous.batch, bytes: previous.bytes + bytes };
	return { batch: previous.batch + 1, bytes };
}

/**
 * The rows in batches of about MAX_BATCH_BYTES each, in order, so no request to D1 carries every
 * row at once; a row's size is its JSON's:
 *   rows of 3, 3 and 1 MB, with the 5 MB limit → [3], [3, 1]
 */
function batchRows<T>(rows: readonly T[]): T[][] {
	const sizes: number[] = map(rows, (row) => Buffer.byteLength(JSON.stringify(row)));
	const start: Place = { batch: 0, bytes: 0 };
	const places = mapWithFeedback(sizes, placeRow, start);
	return pipe(
		zip(rows, places),
		groupBy(([, place]) => place.batch),
		values(),
		map((batch) => map(batch, ([row]) => row)),
	);
}

/**
 * Writes the rows to a deployment's production database, or the local one, in batches; what each
 * batch's write gave, in order. Each batch is all or nothing; a run that fails partway leaves the
 * batches before it written. The database is closed either way:
 *   3 batches, each adding its new rows and counting them → [12, 0, 4]
 */
export async function writeInBatches<T, R>({
	rows,
	write,
	production,
	deployment,
}: {
	rows: readonly T[];
	/** Writes one batch, e.g. an upsert. */
	write: (batch: T[]) => Promise<R>;
	/** Whether to write production's database rather than the local one. */
	production: boolean;
	/** Whose production database: main's or preview's (listTargetDeployments). */
	deployment: Deployment;
}): Promise<R[]> {
	const close = await connectDatabase({ production, deployment });

	/**
	 * One batch after another, so a failure stops the rest; rethrown once the database is closed.
	 * A function, so a row JSON cannot hold (a BigInt) is caught as it is batched too.
	 */
	const written = await safe(() => mapInSequence(batchRows(rows), write));
	await close();
	return written.unwrap();
}
