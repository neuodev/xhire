import { batch, db } from "@/db";
import type { NewQuestion } from "@/schemas/questions";

/** The id of the question indexed under this source and source id, as a subquery. */
function idOf({ source, sourceId }: Pick<NewQuestion, "source" | "sourceId">) {
	return db
		.selectFrom("questions")
		.select("id")
		.where("source", "=", source)
		.where("sourceId", "=", sourceId);
}

/**
 * The question index (questions and question_solutions, see migrations/0031_questions.sql): a
 * row per question, statement included, and a row per solution.
 */
export class Questions {
	/**
	 * Indexes the questions with their solutions. A question indexed before, by source and
	 * source id, is updated and keeps its id, so what links to it still does; its solutions are
	 * replaced. One batch: all of it, or none. One statement per row, as D1 binds at most 100
	 * values a statement.
	 */
	async upsert(questions: readonly NewQuestion[]): Promise<void> {
		if (questions.length === 0) return;
		await batch(
			questions.flatMap(({ solutions, ...question }) => [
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
							officialSolution: eb.ref("excluded.officialSolution"),
						})),
					),
				db.deleteFrom("questionSolutions").where("questionId", "=", idOf(question)),
				...solutions.map((solution) =>
					db
						.insertInto("questionSolutions")
						.values({ ...solution, id: crypto.randomUUID(), questionId: idOf(question) }),
				),
			]),
		);
	}
}
