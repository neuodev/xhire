import { describe, expect, it } from "vitest";

import type { Statement } from "@/database";
import { local, type Sqlite } from "@/node/local";

const COUNTERS = "select changes() as changes, last_insert_rowid() as lastRowId";

/**
 * A stand-in for node:sqlite's DatabaseSync, which only exists in Node: it records every
 * statement and its parameters, answers queries with `rows`, and fails any statement
 * containing "fail".
 */
function sqlite(rows: unknown[] = []) {
	const ran: { sql: string; params: unknown[] }[] = [];
	const executed: string[] = [];
	const fake: Sqlite = {
		prepare: (sql) => ({
			all: (...params) => {
				if (sql === COUNTERS) return [{ changes: 1, lastRowId: 3 }];
				if (sql.includes("fail")) throw new Error("SQLITE_ERROR");
				ran.push({ sql, params });
				return rows;
			},
		}),
		exec: (sql) => {
			executed.push(sql);
		},
	};
	return { fake, ran, executed };
}

describe("local", () => {
	it("runs a statement, with D1's meta read from SQLite's counters", async () => {
		const { fake, ran } = sqlite([{ id: 1 }]);

		const rows = await local(fake).prepare("select ?").bind("a").all();

		expect(rows).toEqual({ results: [{ id: 1 }], meta: { changes: 1, last_row_id: 3 } });
		expect(ran).toEqual([{ sql: "select ?", params: ["a"] }]);
	});

	it("stores booleans as 1 and 0, as D1 does, and passes other values through", async () => {
		const { fake, ran } = sqlite();
		const bytes = new Uint8Array([1]);

		await local(fake).prepare("insert").bind(true, false, null, 2, 3n, "s", bytes).all();

		expect(ran.at(0)?.params).toEqual([1, 0, null, 2, 3n, "s", bytes]);
	});

	it("refuses a value SQLite cannot store", async () => {
		const { fake } = sqlite();

		await expect(local(fake).prepare("insert").bind({}).all()).rejects.toThrow(
			"SQLite cannot store a object",
		);
	});

	it("runs a batch in one transaction, and commits it", async () => {
		const { fake, ran, executed } = sqlite([{ id: 2 }]);
		const database = local(fake);

		const rows = await database.batch([
			database.prepare("insert").bind(1),
			database.prepare("select").bind(),
		]);

		expect(rows).toHaveLength(2);
		expect(ran.map(({ sql }) => sql)).toEqual(["insert", "select"]);
		expect(executed).toEqual(["begin", "commit"]);
	});

	it("rolls the whole batch back when a statement fails", async () => {
		const { fake, executed } = sqlite();
		const database = local(fake);

		await expect(
			database.batch([database.prepare("insert").bind(1), database.prepare("fail").bind()]),
		).rejects.toThrow("SQLITE_ERROR");
		expect(executed).toEqual(["begin", "rollback"]);
	});

	it("refuses a statement it did not prepare in a batch", async () => {
		const { fake } = sqlite();
		const foreign: Statement = {
			all: async () => ({ results: [], meta: { changes: 0, last_row_id: 0 } }),
		};

		await expect(local(fake).batch([foreign])).rejects.toThrow(
			"A local batch takes only statements it prepared",
		);
	});
});
