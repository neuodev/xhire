import { newOrgId, newUserId } from "@xhire/common";
import { type Expression, type Insertable, Kysely, SqliteIntrospector, sql } from "kysely";
import { sum, times } from "remeda";
import { describe, expect, it } from "vitest";

import { among, batch, chunked, db, hasWords, type Tables } from "@/db";
import { d1, MAX_PARAMETERS } from "@/dialect";

/** A custom assessment: a row any test can write, binding 10 parameters. */
function assessmentRow(
	id: string,
	title: string,
	createdAt: number,
): Insertable<Tables["assessments"]> {
	return {
		id,
		kind: "custom",
		orgId: newOrgId(),
		createdBy: newUserId(),
		title,
		focus: title,
		tags: "[]",
		rubric: "[]",
		createdAt,
		updatedAt: createdAt,
	};
}

/** An insert of a custom assessment (assessmentRow). */
function insertAssessment(id: string, title: string, createdAt: number) {
	return db.insertInto("assessments").values(assessmentRow(id, title, createdAt));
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

/**
 * A query adding up the numbers 0 to count − 1, each bound as a parameter of its own:
 *   3 → select ? + ? + ? as "total", binding [0, 1, 2] → 3
 */
function sumNumbers(count: number) {
	const numbers = times(count, (n) => sql<number>`${n}`);
	return db.selectNoFrom(sql<number>`${sql.join(numbers, sql` + `)}`.as("total"));
}

describe("prepare", () => {
	/** 0 + 1 + … + 99 = 99 × 100 / 2 = 4,950. */
	it("binds as many parameters as D1 does, 100", async () => {
		expect(await sumNumbers(MAX_PARAMETERS).execute()).toEqual([{ total: 4_950 }]);
	});

	it("refuses a statement binding more, alone or in a batch, before D1 sees it", async () => {
		const refused = /D1 binds at most 100 parameters to a statement; this one binds 101: select/;

		await expect(sumNumbers(MAX_PARAMETERS + 1).execute()).rejects.toThrow(refused);
		await expect(batch([sumNumbers(MAX_PARAMETERS + 1)])).rejects.toThrow(refused);
	});

	it("shows the start of a refused statement, not all of it", async () => {
		const failure = await sumNumbers(1_000)
			.execute()
			.catch((error: unknown) => error);

		expect(failure).toBeInstanceOf(Error);
		expect(String(failure)).toHaveLength(
			"Error: D1 binds at most 100 parameters to a statement; this one binds 1000: ".length + 200,
		);
	});
});

describe("chunked", () => {
	/** An insert of 150 assessments: 10 columns each, so 10 a statement → 15 statements. */
	it("splits an insert into statements D1 binds, and writes every row in one batch", async () => {
		const ids = times(150, () => crypto.randomUUID());
		const statements = chunked(ids, (chunk) =>
			db.insertInto("assessments").values(chunk.map((id) => assessmentRow(id, "Giza", 4))),
		);

		await batch(statements);

		expect(statements).toHaveLength(15);
		expect(
			statements.every((statement) => statement.compile().parameters.length <= MAX_PARAMETERS),
		).toBe(true);
		const written = await db
			.selectFrom("assessments")
			.select("id")
			.where("title", "=", "Giza")
			.execute();
		expect(written).toHaveLength(150);
	});

	/**
	 * Rows binding 60, 30, 10 and 50, in order: 60 + 30 + 10 = 100 fills the first statement, 50
	 * the second. Splitting by the widest row (60) would give each its own: 4.
	 */
	it("fills each statement with as many rows from the front as fit, in order", async () => {
		const statements = chunked([60, 30, 10, 50], (chunk) => sumNumbers(sum(chunk)));

		expect(statements.map((statement) => statement.compile().parameters.length)).toEqual([100, 50]);
		const totals = await batch(statements);
		/** 0 + 1 + … + 99 = 4,950; 0 + 1 + … + 49 = 1,225. */
		expect(totals.map(({ rows }) => rows)).toEqual([[{ total: 4_950 }], [{ total: 1_225 }]]);
	});

	it("gives no statement for no rows", () => {
		expect(chunked([], (chunk: number[]) => sumNumbers(sum(chunk)))).toEqual([]);
	});

	/** A row binding 150 alone fits no statement: it gets one of its own, which prepare refuses. */
	it("gives a row too wide for any statement one of its own", async () => {
		const statements = chunked([150, 150], (chunk) => sumNumbers(sum(chunk)));

		expect(statements).toHaveLength(2);
		await expect(batch(statements)).rejects.toThrow(/this one binds 150/);
	});
});

describe("among", () => {
	it("matches any of 150 values, bound as one parameter", async () => {
		const ids = times(150, () => crypto.randomUUID());
		const kept = ids.at(-1);
		if (kept === undefined) throw new Error("No id");
		await insertAssessment(kept, "Siwa", 5).execute();

		const query = db.selectFrom("assessments").select("id").where("id", "in", among(ids));

		expect(query.compile().parameters).toHaveLength(1);
		expect(await query.execute()).toEqual([{ id: kept }]);
	});

	it("matches nothing for no values", async () => {
		const id = crypto.randomUUID();
		await insertAssessment(id, "Dahab", 6).execute();

		expect(
			await db.selectFrom("assessments").select("id").where("id", "in", among([])).execute(),
		).toEqual([]);
	});
});

describe("hasWords", () => {
	/** "suez canal" and 148 more words, all in the title: one parameter, not 150. */
	it("matches a text holding every one of 150 words, bound as one parameter", async () => {
		const words = ["suez", "canal", ...times(148, () => "canal")];
		const id = crypto.randomUUID();
		await insertAssessment(id, "Suez Canal crossing", 7).execute();

		const query = db
			.selectFrom("assessments")
			.select("id")
			.where("id", "=", id)
			.where(hasWords(sql<string>`lower(title)`, words.join(" ")));

		expect(query.compile().parameters).toHaveLength(2);
		expect(await query.execute()).toEqual([{ id }]);
	});

	it("misses a text missing one word, and a null text; matches anything for no word", async () => {
		const id = crypto.randomUUID();
		await insertAssessment(id, "Suez Canal crossing", 8).execute();
		const matches = (text: Expression<string>, query: string) =>
			db
				.selectFrom("assessments")
				.select("id")
				.where("id", "=", id)
				.where(hasWords(text, query))
				.execute();

		expect(await matches(sql<string>`lower(title)`, "suez nile")).toEqual([]);
		expect(await matches(sql<string>`null`, "suez")).toEqual([]);
		expect(await matches(sql<string>`null`, "  ")).toEqual([{ id }]);
	});
});
