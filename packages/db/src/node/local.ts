import { safe } from "@xhire/common";
import { z } from "zod";

import type { Database, Meta, Rows, Statement } from "@/database";

/**
 * D1 on a local SQLite file, for the engine in development: the very file `pnpm web dev`
 * keeps its local D1 database in (web/.wrangler/state/v3/d1/…), so both see the same data.
 * The engine opens it with Node's built-in node:sqlite and hands it over:
 *
 *   const database = local(new DatabaseSync(file));
 *   setDb(() => database);
 */

/** A value SQLite stores. */
type Value = null | number | bigint | string | Uint8Array;

/** The slice of node:sqlite's DatabaseSync used here, so this package needs no Node types. */
export interface Sqlite {
	prepare(sql: string): { all(...params: Value[]): unknown[] };
	exec(sql: string): void;
}

const MetaSchema = z.strictObject({ changes: z.number(), lastRowId: z.number() });

/** D1 stores booleans as 1 and 0; node:sqlite refuses them, so they are converted here. */
function toValue(value: unknown): Value {
	if (typeof value === "boolean") return value ? 1 : 0;
	if (
		value === null ||
		typeof value === "number" ||
		typeof value === "bigint" ||
		typeof value === "string" ||
		value instanceof Uint8Array
	)
		return value;
	throw new Error(`SQLite cannot store a ${typeof value}`);
}

/**
 * The rows of a statement, typed as its caller asked: the models parse every row with their
 * own zod schemas.
 */
function rows<T>(results: readonly unknown[]): T[] {
	return z.array(z.custom<T>()).parse(results);
}

class LocalStatement implements Statement {
	constructor(
		private readonly sqlite: Sqlite,
		private readonly sql: string,
		private readonly params: readonly unknown[],
	) {}

	async all<T = unknown>(): Promise<Rows<T>> {
		return this.run<T>();
	}

	/**
	 * Runs now, synchronously, as node:sqlite does; D1's meta comes from SQLite's own
	 * counters, read right after on the same connection.
	 */
	run<T>(): Rows<T> {
		const results = this.sqlite.prepare(this.sql).all(...this.params.map(toValue));
		const [counters] = this.sqlite
			.prepare("select changes() as changes, last_insert_rowid() as lastRowId")
			.all();
		const { changes, lastRowId } = MetaSchema.parse(counters);
		const meta: Meta = { changes, last_row_id: lastRowId };
		return { results: rows<T>(results), meta };
	}
}

class Local implements Database {
	constructor(private readonly sqlite: Sqlite) {}

	prepare(sql: string) {
		return { bind: (...params: unknown[]) => new LocalStatement(this.sqlite, sql, params) };
	}

	/** One transaction, as D1 runs a batch: every statement, or none if one fails. */
	async batch<T = unknown>(statements: Statement[]): Promise<Rows<T>[]> {
		const local = statements.map((statement) => {
			if (!(statement instanceof LocalStatement))
				throw new Error("A local batch takes only statements it prepared");
			return statement;
		});
		this.sqlite.exec("begin");
		const ran = safe(() => local.map((statement) => statement.run<T>()));
		this.sqlite.exec(ran.errored() ? "rollback" : "commit");
		return ran.unwrap();
	}
}

/** D1 on a SQLite file node:sqlite opened: local(new DatabaseSync(file)). */
export function local(sqlite: Sqlite): Database {
	return new Local(sqlite);
}
