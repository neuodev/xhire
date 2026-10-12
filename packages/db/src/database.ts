/**
 * The D1 database every query runs on, wherever the code runs. In a Worker it is the `DB`
 * binding (`@xhire/db` plugs it in); in Node, the engine plugs in D1's REST API or a local
 * SQLite file (`@xhire/db/node`). The source is a function, not a value, because a Worker's
 * binding belongs to the request using it.
 *
 * These types are the slice of D1's API the dialect and batch() use. A Worker's D1Database
 * satisfies them as it is; the Node adapters implement them.
 */

/** What D1 reports about one statement it ran. */
export type Meta = { changes: number; last_row_id: number };

/** The rows one statement returned, and its meta. */
export type Rows<T> = { results: T[]; meta: Meta };

/** A statement with its parameters bound, ready to run alone or in a batch. */
export interface Statement {
	all<T = unknown>(): Promise<Rows<T>>;
}

export interface Database {
	prepare(sql: string): { bind(...values: unknown[]): Statement };
	/** Runs the statements as one transaction: all of them, or none if one fails. */
	batch<T = unknown>(statements: Statement[]): Promise<Rows<T>[]>;
}

let source: (() => Database) | null = null;

/** Plugs in where queries run. Called once, when the runtime starts, before any query. */
export function setDb(get: () => Database): void {
	source = get;
}

/** The database to run a query on now. */
export function db(): Database {
	if (source === null) throw new Error("No database: call setDb() first");
	return source();
}
