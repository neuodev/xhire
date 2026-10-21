import { describe, expect, it } from "vitest";

import { db } from "@/db";
import { Questions } from "@/models/questions";
import {
	type NewQuestion,
	type NewSolution,
	QuestionSchema,
	SolutionSchema,
} from "@/schemas/questions";

const questions = new Questions();

/** More solutions than one insert binds, so a question's take several. */
const MANY = 30;

/** A solution to Two Sum, under a source id no other test uses, with `changes`. */
function solution(changes: Partial<NewSolution> = {}): NewSolution {
	return {
		sourceId: crypto.randomUUID(),
		title: "Easy hash map",
		author: "rahulvarma5297",
		upvotes: 12_260,
		content: "```python\nseen = {}\n```",
		...changes,
	};
}

/** Two Sum with one solution, under a source id no other test uses, with `changes`. */
function question(changes: Partial<NewQuestion> = {}): NewQuestion {
	return {
		source: "leetcode",
		sourceId: crypto.randomUUID(),
		number: "1",
		title: "Two Sum",
		difficulty: "easy",
		tags: ["Array", "Hash Table"],
		statement: "<p>Given an array of integers <code>nums</code></p>",
		officialSolution: "## Approach 1: Brute Force",
		solutions: [solution()],
		...changes,
	};
}

/** The question's row, or undefined if it is not indexed. */
async function indexed({ source, sourceId }: NewQuestion) {
	const row = await db
		.selectFrom("questions")
		.selectAll()
		.where("source", "=", source)
		.where("sourceId", "=", sourceId)
		.executeTakeFirst();
	if (row === undefined) return undefined;
	return QuestionSchema.parse(row);
}

/** The solutions indexed for the question with this id, by their source id. */
async function solutionsOf(id: string) {
	const rows = await db
		.selectFrom("questionSolutions")
		.selectAll()
		.where("questionId", "=", id)
		.orderBy("sourceId")
		.execute();
	return rows.map((row) => SolutionSchema.parse(row));
}

/** What the index holds for these solutions of the question with this id. */
function stored(id: string, solutions: readonly NewSolution[]) {
	return [...solutions]
		.sort((a, b) => a.sourceId.localeCompare(b.sourceId))
		.map((each) => ({ ...each, id: expect.any(String), questionId: id }));
}

describe("Questions.upsert", () => {
	it("indexes a question with its statement and solutions", async () => {
		const twoSum = question();

		await questions.upsert([twoSum]);

		const { solutions, ...row } = twoSum;
		const found = await indexed(twoSum);
		expect(found).toEqual({ ...row, id: expect.any(String) });
		if (!found) throw new Error("Two Sum is not indexed");
		expect(await solutionsOf(found.id)).toEqual(stored(found.id, solutions));
	});

	it("indexes a question with no official solution or number", async () => {
		const custom = question({ source: "custom", number: null, officialSolution: null });

		await questions.upsert([custom]);

		expect(await indexed(custom)).toMatchObject({ number: null, officialSolution: null });
	});

	it("updates a question indexed before, keeping its id", async () => {
		const twoSum = question();
		await questions.upsert([twoSum]);
		const before = await indexed(twoSum);

		const renamed = question({
			sourceId: twoSum.sourceId,
			title: "Two Sum II",
			difficulty: "medium",
			tags: ["Array"],
			statement: "<p>A sorted array</p>",
			officialSolution: null,
		});
		await questions.upsert([renamed]);

		const { solutions: _, ...row } = renamed;
		expect(await indexed(twoSum)).toEqual({ ...row, id: before?.id });
	});

	it("replaces a question's solutions, dropping one its source deleted", async () => {
		const kept = solution();
		const twoSum = question({ solutions: [kept, solution()] });
		await questions.upsert([twoSum]);

		const added = solution({ upvotes: 3 });
		await questions.upsert([{ ...twoSum, solutions: [kept, added] }]);

		const found = await indexed(twoSum);
		if (!found) throw new Error("Two Sum is not indexed");
		expect(await solutionsOf(found.id)).toEqual(stored(found.id, [kept, added]));
	});

	it("indexes more solutions than one statement binds", async () => {
		const twoSum = question({ solutions: Array.from({ length: MANY }, () => solution()) });

		await questions.upsert([twoSum]);

		const found = await indexed(twoSum);
		if (!found) throw new Error("Two Sum is not indexed");
		expect(await solutionsOf(found.id)).toHaveLength(MANY);
	});

	it("indexes several questions in one batch", async () => {
		const added = [question(), question()];

		await questions.upsert(added);

		for (const each of added) expect(await indexed(each)).toBeDefined();
	});

	it("indexes nothing for no questions", async () => {
		await expect(questions.upsert([])).resolves.toBeUndefined();
	});
});
