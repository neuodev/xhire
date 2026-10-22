import { describe, expect, it } from "vitest";

import { db } from "@/db";
import { Questions } from "@/models/questions";
import { type NewQuestion, QuestionSchema } from "@/schemas/questions";

const questions = new Questions();

/** Two Sum with its solution, under a source id no other test uses, with `changes`. */
function question(changes: Partial<NewQuestion> = {}): NewQuestion {
	return {
		source: "leetcode",
		sourceId: crypto.randomUUID(),
		number: "1",
		title: "Two Sum",
		difficulty: "easy",
		tags: ["Array", "Hash Table"],
		statement: "<p>Given an array of integers <code>nums</code></p>",
		solution: "## Approach 1: Brute Force",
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

describe("Questions.upsert", () => {
	it("indexes a question with its statement and solution", async () => {
		const twoSum = question();

		await questions.upsert([twoSum]);

		expect(await indexed(twoSum)).toEqual({ ...twoSum, id: expect.any(String) });
	});

	it("indexes a question with no solution or number", async () => {
		const custom = question({ source: "custom", number: null, solution: null });

		await questions.upsert([custom]);

		expect(await indexed(custom)).toMatchObject({ number: null, solution: null });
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
			solution: null,
		});
		await questions.upsert([renamed]);

		expect(await indexed(twoSum)).toEqual({ ...renamed, id: before?.id });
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
