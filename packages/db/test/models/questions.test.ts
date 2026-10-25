import { newWord } from "@test/fixtures";
import { describe, expect, it } from "vitest";

import { db } from "@/db";
import { Questions } from "@/models/questions";
import {
	type NewQuestion,
	QUESTIONS_PER_PAGE,
	type QuestionFilters,
	QuestionSchema,
} from "@/schemas/questions";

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

/** No filter, on the first page, as the list opens. */
const ANY: QuestionFilters = { query: "", difficulty: null, topic: null, page: 1 };

/** The titles of a page's questions, in order. */
async function titles(filters: QuestionFilters): Promise<string[]> {
	return (await questions.list(filters)).questions.map(({ title }) => title);
}

describe("Questions.get", () => {
	it("reads a question whole, and null for none", async () => {
		const twoSum = question();
		await questions.upsert([twoSum]);
		const row = await indexed(twoSum);
		if (row === undefined) throw new Error("the question should be indexed");

		expect(await questions.get(row.id)).toEqual(row);
		expect(await questions.get(crypto.randomUUID())).toBeNull();
	});
});

describe("Questions.list", () => {
	it("lists in the source's order by number, custom ones last", async () => {
		const word = newWord();
		await questions.upsert([
			question({ number: "10", title: `${word} ten` }),
			question({ source: "custom", number: null, title: `${word} custom` }),
			question({ number: "9", title: `${word} nine` }),
			question({ number: "2", title: `${word} two` }),
		]);

		expect(await titles({ ...ANY, query: word })).toEqual([
			`${word} two`,
			`${word} nine`,
			`${word} ten`,
			`${word} custom`,
		]);
	});

	it("summarizes each, without its statement or solution", async () => {
		const word = newWord();
		await questions.upsert([question({ title: word })]);

		expect((await questions.list({ ...ANY, query: word })).questions).toEqual([
			{
				id: expect.any(String),
				number: "1",
				title: word,
				difficulty: "easy",
				tags: ["Array", "Hash Table"],
			},
		]);
	});

	it("matches every word, a topic, and a difficulty, counting each difficulty among the rest", async () => {
		const word = newWord();
		const topic = newWord();
		await questions.upsert([
			question({ title: `${word} two sum`, tags: [topic] }),
			question({ title: `${word} three sum`, difficulty: "medium", tags: [topic] }),
			question({ title: `${word} two pointers`, difficulty: "hard" }),
		]);

		expect(await titles({ ...ANY, query: `${word} sum two` })).toEqual([`${word} two sum`]);
		const medium = await questions.list({ ...ANY, query: word, topic, difficulty: "medium" });
		expect(medium.questions.map(({ title }) => title)).toEqual([`${word} three sum`]);
		expect(medium).toMatchObject({ total: 1, counts: { easy: 1, medium: 1, hard: 0 } });
	});

	it("pages through the matches, and shows the last page for one past it", async () => {
		const word = newWord();
		const many = Array.from({ length: QUESTIONS_PER_PAGE + 1 }, (_, index) =>
			question({ number: String(index + 1), title: `${word} ${index + 1}` }),
		);
		await questions.upsert(many);

		const first = await questions.list({ ...ANY, query: word });
		expect(first).toMatchObject({ total: QUESTIONS_PER_PAGE + 1, page: 1, pages: 2 });
		expect(first.questions).toHaveLength(QUESTIONS_PER_PAGE);
		const past = await questions.list({ ...ANY, query: word, page: 9 });
		expect(past).toMatchObject({ page: 2, pages: 2 });
		expect(past.questions.map(({ title }) => title)).toEqual([`${word} ${QUESTIONS_PER_PAGE + 1}`]);
	});

	it("gives one empty page when nothing matches", async () => {
		expect(await questions.list({ ...ANY, query: newWord() })).toEqual({
			questions: [],
			total: 0,
			page: 1,
			pages: 1,
			counts: { easy: 0, medium: 0, hard: 0 },
		});
	});
});

describe("Questions.topics", () => {
	it("lists every topic once, alphabetically", async () => {
		const topic = newWord();
		await questions.upsert([question({ tags: [topic, "Array"] }), question({ tags: [topic] })]);

		const topics = await questions.topics();

		expect(topics.filter((each) => each === topic)).toHaveLength(1);
		expect(topics).toEqual([...topics].sort());
	});
});
