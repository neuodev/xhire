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
 * D1 binds the parameters of a query Kysely compiled, on the database plugged in (see
 * database.ts): the `DB` binding of the request running it, in a Worker.
 */
export function prepare(query: CompiledQuery): Statement {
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
