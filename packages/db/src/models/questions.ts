import { type Expression, type SqlBool, sql } from "kysely";
import { z } from "zod";

import { batch, db, expr, hasWords } from "@/db";
import {
	type NewQuestion,
	QUESTIONS_PER_PAGE,
	type Question,
	type QuestionFilters,
	type QuestionPage,
	QuestionSchema,
	QuestionSummarySchema,
} from "@/schemas/questions";

/** Each difficulty's count, as list() reads it. */
const CountsSchema = z.strictObject({ easy: z.number(), medium: z.number(), hard: z.number() });

/** A topic, as topics() reads it. */
const TopicSchema = z.strictObject({ topic: z.string() });

/**
 * Questions matching every word of the query in the number or title, and the topic.
 *   "two sum" → "Two Sum";  "1" → number 1, among others
 */
function matching({ query, topic }: QuestionFilters): Expression<SqlBool> {
	const text = sql<string>`lower(coalesce(number, '') || ' ' || title)`;
	const tagged = sql<SqlBool>`exists (select 1 from json_each(questions.tags) where json_each.value = ${topic})`;
	return expr.and([hasWords(text, query), ...(topic === null ? [] : [tagged])]);
}

/** The questions of this difficulty; every question for null. */
function ofDifficulty(difficulty: QuestionFilters["difficulty"]): Expression<SqlBool> {
	if (difficulty === null) return expr.lit(true);
	return expr("questions.difficulty", "=", difficulty);
}

/**
 * The question index (questions, see migrations/0031_questions.sql): a row per question,
 * statement and solution included.
 */
export class Questions {
	/** A question, statement and solution included; null for none. */
	async get(id: string): Promise<Question | null> {
		const row = await db
			.selectFrom("questions")
			.selectAll()
			.where("id", "=", id)
			.executeTakeFirst();
		return row === undefined ? null : QuestionSchema.parse(row);
	}

	/** A page of the matches by number, custom ones last, and each difficulty's count. */
	async list(filters: QuestionFilters): Promise<QuestionPage> {
		/** Each difficulty's matches under the other filters, so they stay put when one is picked. */
		const counts = CountsSchema.parse(
			await db
				.selectFrom("questions")
				.select([
					sql<number>`coalesce(sum(difficulty = 'easy'), 0)`.as("easy"),
					sql<number>`coalesce(sum(difficulty = 'medium'), 0)`.as("medium"),
					sql<number>`coalesce(sum(difficulty = 'hard'), 0)`.as("hard"),
				])
				.where(matching(filters))
				.executeTakeFirst(),
		);
		const { difficulty } = filters;
		const all = counts.easy + counts.medium + counts.hard;
		const total = difficulty === null ? all : counts[difficulty];
		/**
		 * At least one page, and a page past the last is the last:
		 *   1,000 matches → ⌈1,000 / 50⌉ = 20 pages;  page 25 → page 20;  0 matches → page 1 of 1
		 */
		const pages = Math.max(1, Math.ceil(total / QUESTIONS_PER_PAGE));
		const page = Math.min(filters.page, pages);

		/** The page's questions: page 2 of 50 each skips the first 50. */
		const rows = await db
			.selectFrom("questions")
			.select(QuestionSummarySchema.keyof().options)
			.where(matching(filters))
			.where(ofDifficulty(difficulty))
			.orderBy(sql`number IS NULL`)
			.orderBy(sql`CAST(number AS INTEGER)`)
			.orderBy("title")
			.limit(QUESTIONS_PER_PAGE)
			.offset((page - 1) * QUESTIONS_PER_PAGE)
			.execute();
		return { questions: z.array(QuestionSummarySchema).parse(rows), total, page, pages, counts };
	}

	/** Every topic, alphabetically: ["Array", "Backtracking"]. */
	async topics(): Promise<string[]> {
		const { rows } = await sql<unknown>`
			SELECT DISTINCT json_each.value AS topic FROM questions, json_each(questions.tags)
			ORDER BY topic
		`.execute(db);
		return z
			.array(TopicSchema)
			.parse(rows)
			.map(({ topic }) => topic);
	}

	/**
	 * Indexes the questions. A question indexed before, by source and source id, is updated and
	 * keeps its id, so what links to it still does. One batch: all of it, or none. One statement
	 * per row, as D1 binds at most 100 values a statement.
	 */
	async upsert(questions: readonly NewQuestion[]): Promise<void> {
		if (questions.length === 0) return;
		await batch(
			questions.map((question) =>
				db
					.insertInto("questions")
					.values({ ...question, id: crypto.randomUUID(), tags: JSON.stringify(question.tags) })
					.onConflict((conflict) =>
						conflict.columns(["source", "sourceId"]).doUpdateSet((eb) => ({
							number: eb.ref("excluded.number"),
							title: eb.ref("excluded.title"),
							difficulty: eb.ref("excluded.difficulty"),
							tags: eb.ref("excluded.tags"),
							statement: eb.ref("excluded.statement"),
							solution: eb.ref("excluded.solution"),
						})),
					),
			),
		);
	}
}
