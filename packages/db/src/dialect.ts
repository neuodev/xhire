/**
 * Kysely's SQLite dialect, running on D1: every query the models build, single or batched, is
 * compiled by Kysely and bound here (prepare) on the database plugged in (see database.ts).
 */
import {
	type CompiledQuery,
	type DatabaseConnection,
	type Dialect,
	type Driver,
	type Kysely,
	type QueryResult,
	SqliteAdapter,
	SqliteIntrospector,
	SqliteQueryCompiler,
} from "kysely";

import { db, type Statement } from "@/database";

/**
 * The most parameters D1 binds to one statement
 * (https://developers.cloudflare.com/d1/platform/limits/). Past it D1 fails the statement with
 * "too many SQL variables". A local SQLite file, which the engine's tests and `pnpm engine dev`
 * run on, binds up to 32,766, so prepare() holds every runtime to D1's limit: a test fails where
 * production would. A statement that can grow with its input stays under it by splitting its rows
 * (chunked) or binding a list as one value (among, hasWords), all in db.ts.
 */
export const MAX_PARAMETERS = 100;

/**
 * How much of a refused statement's SQL its error shows: enough to tell which query it is
 * ("insert into "model_usage" ("id", "org_id", …"), short of a 1,000-row insert's whole text.
 */
const SQL_SHOWN = 200;

/**
 * D1 binds the parameters of a query Kysely compiled, on the database plugged in (see
 * database.ts): the `DB` binding of the request running it, in a Worker. Refuses a query binding
 * more than D1 does, before it is sent, wherever it runs:
 *   4 usage rows × 26 columns = 104 parameters → throws, naming 104 and the insert
 */
export function prepare(query: CompiledQuery): Statement {
	const bound = query.parameters.length;
	if (bound > MAX_PARAMETERS)
		throw new Error(
			`D1 binds at most ${MAX_PARAMETERS} parameters to a statement; this one binds ${bound}: ${query.sql.slice(0, SQL_SHOWN)}`,
		);
	return db()
		.prepare(query.sql)
		.bind(...query.parameters);
}

/** D1 is a binding, not a connection: there is nothing to open, pool or close. */
async function nothing(): Promise<void> {}

/**
 * D1 runs a transaction only as a batch of statements sent together; it cannot hold one open
 * across awaits. Atomic writes go through batch() instead.
 */
async function noTransactions(): Promise<never> {
	throw new Error("D1 has no interactive transactions; use batch() for atomic writes");
}

/** The one connection every query runs on: it binds the query (prepare) and reads D1's meta. */
const connection: DatabaseConnection = {
	async executeQuery<R>(query: CompiledQuery): Promise<QueryResult<R>> {
		const { results, meta } = await prepare(query).all<R>();
		return {
			rows: results,
			numAffectedRows: BigInt(meta.changes),
			insertId: BigInt(meta.last_row_id),
		};
	},
	streamQuery() {
		throw new Error("D1 cannot stream query results");
	},
};

/** Hands Kysely the one connection, and refuses the transactions D1 cannot hold open. */
const driver: Driver = {
	init: nothing,
	acquireConnection: async () => connection,
	releaseConnection: nothing,
	beginTransaction: noTransactions,
	commitTransaction: noTransactions,
	rollbackTransaction: noTransactions,
	destroy: nothing,
};

/** Kysely's SQLite dialect, running on D1. */
export const d1: Dialect = {
	createAdapter: () => new SqliteAdapter(),
	createDriver: () => driver,
	createIntrospector: (db: Kysely<unknown>) => new SqliteIntrospector(db),
	createQueryCompiler: () => new SqliteQueryCompiler(),
};
