import { batch, db } from "@/db";
import type { NewQuestion } from "@/schemas/questions";

/**
 * The question index (questions, see migrations/0031_questions.sql): a row per question,
 * statement and solution included.
 */
export class Questions {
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
