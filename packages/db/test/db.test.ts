import { Kysely, SqliteIntrospector } from "kysely";
import { describe, expect, it } from "vitest";

import { batch, db } from "@/db";
import { d1 } from "@/dialect";

/** An insert of a custom assessment: a row any test can write. */
function insertAssessment(id: string, title: string, createdAt: number) {
	return db.insertInto("assessments").values({
		id,
		kind: "custom",
		orgId: "org_test",
		createdBy: "user_test",
		title,
		focus: title,
		tags: "[]",
		rubric: "[]",
		dataFiles: "[]",
		createdAt,
		updatedAt: createdAt,
	});
}

describe("db", () => {
	it("maps camelCase names to snake_case columns and back", async () => {
		const id = crypto.randomUUID();
		await insertAssessment(id, "Suez", 1).execute();

		const query = db.selectFrom("assessments").select("createdAt").where("id", "=", id);

		expect(query.compile().sql).toBe('select "created_at" from "assessments" where "id" = ?');
		expect(await query.executeTakeFirst()).toEqual({ createdAt: 1 });
	});

	// D1 refuses the queries SQLite introspection runs (SQLITE_AUTH); the dialect only has to
	// provide one.
	it("provides SQLite's introspector", () => {
		expect(d1.createIntrospector(db)).toBeInstanceOf(SqliteIntrospector);
	});

	it("refuses interactive transactions", async () => {
		await expect(db.transaction().execute(async () => {})).rejects.toThrow(
			"D1 has no interactive transactions; use batch() for atomic writes",
		);
	});

	it("refuses to stream", async () => {
		const stream = db.selectFrom("assessments").selectAll().stream();

		await expect(stream.next()).rejects.toThrow("D1 cannot stream query results");
	});

	it("has nothing to destroy", async () => {
		// Its own instance: destroying the shared one would end it for every other test.
		await expect(new Kysely({ dialect: d1 }).destroy()).resolves.toBeUndefined();
	});
});

describe("batch", () => {
	it("returns each query's camelCase rows and changes", async () => {
		const id = crypto.randomUUID();

		const results = await batch([
			insertAssessment(id, "Luxor", 2),
			db.selectFrom("assessments").select(["id", "createdAt"]).where("id", "=", id),
		]);

		expect(results).toEqual([
			{ rows: [], changes: 1 },
			{ rows: [{ id, createdAt: 2 }], changes: 0 },
		]);
	});

	it("applies all of the queries or none of them", async () => {
		const id = crypto.randomUUID();

		await expect(
			batch([insertAssessment(id, "Aswan", 3), insertAssessment(id, "Aswan again", 3)]),
		).rejects.toThrow(/UNIQUE constraint failed/);

		expect(await db.selectFrom("assessments").where("id", "=", id).selectAll().execute()).toEqual(
			[],
		);
	});
});
