import { newQuestion, newWord } from "@test/fixtures";
import { companyCopy, draftAsking, edit, publishedAsking } from "@test/questions";
import { application, ourQuestion } from "@test/seed";
import { newApplicationId, newOrgId, newQuestionId, newUserId, type OrgId } from "@xhire/common";
import { times } from "remeda";
import { describe, expect, it } from "vitest";

import { CursorError, encodeCursor } from "@/cursor";
import { db } from "@/db";
import { Jobs } from "@/models/jobs";
import { Questions } from "@/models/questions";
import { CuratedQuestions } from "@/models/questions/curated";
import type { Page } from "@/schemas/page";
import {
	type NewQuestion,
	QUESTIONS_PER_PAGE,
	type QuestionFilters,
	QuestionSchema,
	type QuestionSummary,
} from "@/schemas/questions";

/** An application no row holds. */
const UNKNOWN_APPLICATION = newApplicationId();

const jobs = new Jobs();
const questions = new Questions();
const ours = new CuratedQuestions();

/** The question's row with its templates, or undefined if it is not indexed. */
async function indexed({ source, sourceId }: NewQuestion) {
	const row = await db
		.selectFrom("questions")
		.selectAll()
		.where("source", "=", source)
		.where("sourceId", "=", sourceId)
		.executeTakeFirst();
	if (row === undefined) return undefined;
	const templates = await db
		.selectFrom("questionTemplates")
		.select(["language", "code"])
		.where("questionId", "=", row.id)
		.execute();
	return {
		...QuestionSchema.parse(row),
		templates: Object.fromEntries(templates.map(({ language, code }) => [language, code])),
	};
}

describe("Questions.upsert", () => {
	it("indexes a question of ours with its statement and solution", async () => {
		const twoSum = newQuestion();

		await questions.upsert([twoSum]);

		expect(await indexed(twoSum)).toEqual({
			...twoSum,
			id: expect.any(String),
			orgId: null,
			createdBy: null,
			basedOn: null,
			status: "published",
			editedAt: null,
			createdAt: expect.any(Number),
			updatedAt: expect.any(Number),
		});
	});

	it("indexes a question with no solution, number or templates", async () => {
		const custom = newQuestion({ source: "custom", number: null, solution: null, templates: {} });

		await questions.upsert([custom]);

		expect(await indexed(custom)).toMatchObject({ number: null, solution: null, templates: {} });
	});

	it("updates a question indexed before and its templates, keeping its id", async () => {
		const twoSum = newQuestion();
		await questions.upsert([twoSum]);
		const before = await indexed(twoSum);

		const renamed = newQuestion({
			sourceId: twoSum.sourceId,
			title: "Two Sum II",
			difficulty: "medium",
			tags: ["Array"],
			statement: "A sorted array",
			solution: null,
			templates: { python: "class Solution:\n    pass", go: "func twoSum() {}" },
		});
		await questions.upsert([renamed]);

		expect(await indexed(twoSum)).toMatchObject({ ...renamed, id: before?.id });
	});

	it("leaves one an admin edited as it is but for its templates, and a draft a draft", async () => {
		const edited = newQuestion();
		const hidden = newQuestion();
		await questions.upsert([edited, hidden]);
		const editedId = (await indexed(edited))?.id;
		const hiddenId = (await indexed(hidden))?.id;
		if (editedId === undefined || hiddenId === undefined) throw new Error("both should be indexed");
		await ours.update(editedId, { title: "Edited by us" });
		await ours.unpublish(hiddenId);

		await questions.upsert([
			{ ...edited, title: "Two Sum II", templates: { go: "func twoSum() {}" } },
			{ ...hidden, title: "Two Sum III" },
		]);

		expect(await indexed(edited)).toMatchObject({
			title: "Edited by us",
			templates: { ...edited.templates, go: "func twoSum() {}" },
		});
		expect(await indexed(hidden)).toMatchObject({ title: "Two Sum III", status: "draft" });
	});

	it("indexes several questions in one batch", async () => {
		const added = [newQuestion(), newQuestion()];

		await questions.upsert(added);

		for (const each of added) expect(await indexed(each)).toBeDefined();
	});

	it("indexes nothing for no questions", async () => {
		await expect(questions.upsert([])).resolves.toBeUndefined();
	});
});

/** No filter, on the first page, as the list opens. */
const ANY: QuestionFilters = { query: "", difficulty: null, topic: null, page: 1 };

/** The titles of a page of our questions, in order. */
async function titles(filters: QuestionFilters): Promise<string[]> {
	return (await questions.list(null, filters)).questions.map(({ title }) => title);
}

describe("Questions.get", () => {
	it("reads ours to anyone, a company's copy to its organization only, and null for none", async () => {
		const orgId = newOrgId();
		const ours = await ourQuestion();
		const copy = await companyCopy({ orgId, jobId: (await draftAsking(orgId, ours.id)).id });

		expect(await questions.get(null, ours.id)).toEqual(ours);
		expect(await questions.get(newOrgId(), ours.id)).toEqual(ours);
		expect(await questions.get(orgId, copy.id)).toEqual(copy);
		expect(await questions.get(newOrgId(), copy.id)).toBeNull();
		expect(await questions.get(null, copy.id)).toBeNull();
		expect(await questions.get(null, newQuestionId())).toBeNull();
	});

	it("reads a draft of ours only to an organization whose job uses it", async () => {
		const orgId = newOrgId();
		const question = await ourQuestion();
		await draftAsking(orgId, question.id);
		await ours.unpublish(question.id);

		expect(await questions.get(orgId, question.id)).toMatchObject({ status: "draft" });
		expect(await questions.get(newOrgId(), question.id)).toBeNull();
		expect(await questions.get(null, question.id)).toBeNull();
	});
});

describe("Questions.ofApplication", () => {
	it("asks the application's job's question, never its solution nor its tags", async () => {
		const { applicationId } = await application();

		expect(await questions.ofApplication(applicationId)).toEqual({
			title: expect.any(String),
			difficulty: "easy",
			statement: "Given an array of integers `nums`",
		});
		expect(await questions.ofApplication(UNKNOWN_APPLICATION)).toBeNull();
	});
});

describe("Questions.readJudged", () => {
	it("reads the application's job's question with its solution, for judging after the call", async () => {
		const { applicationId } = await application();

		expect(await questions.readJudged(applicationId)).toEqual({
			title: expect.any(String),
			difficulty: "easy",
			statement: "Given an array of integers `nums`",
			solution: "## Approach 1: Brute force",
		});
		expect(await questions.readJudged(UNKNOWN_APPLICATION)).toBeNull();
	});
});

describe("Questions.templates", () => {
	it("opens the job's copy with the templates of the one of ours it is based on", async () => {
		const { applicationId } = await application();

		expect(await questions.templates(applicationId)).toEqual(newQuestion().templates);
		expect(await questions.templates(UNKNOWN_APPLICATION)).toEqual({});
	});
});

describe("Questions.list", () => {
	it("leaves our drafts out, even for an organization whose job uses one", async () => {
		const orgId = newOrgId();
		const question = await ourQuestion();
		await draftAsking(orgId, question.id);
		await ours.unpublish(question.id);

		const listed = await questions.list(orgId, { ...ANY, query: question.title });

		expect(listed.questions).toEqual([]);
	});

	it("lists in the source's order by number, custom ones last", async () => {
		const word = newWord();
		await questions.upsert([
			newQuestion({ number: "10", title: `${word} ten` }),
			newQuestion({ source: "custom", number: null, title: `${word} custom` }),
			newQuestion({ number: "9", title: `${word} nine` }),
			newQuestion({ number: "2", title: `${word} two` }),
		]);

		expect(await titles({ ...ANY, query: word })).toEqual([
			`${word} two`,
			`${word} nine`,
			`${word} ten`,
			`${word} custom`,
		]);
	});

	it("lists an organization's own copies first, never another's, and ours only for null", async () => {
		const orgId = newOrgId();
		const word = newWord();
		await questions.upsert([newQuestion({ title: `${word} ours` })]);
		const { questions: found } = await questions.list(null, { ...ANY, query: word });
		const id = found.at(0)?.id;
		if (id === undefined) throw new Error("the question should be listed");
		const other = newOrgId();
		const copied = { title: `${word} copy` };
		await edit({ orgId, jobId: (await draftAsking(orgId, id)).id }, copied);
		await edit({ orgId: other, jobId: (await draftAsking(other, id)).id }, copied);

		const listed = await questions.list(orgId, { ...ANY, query: word });
		expect(listed.questions.map(({ orgId: owner }) => owner)).toEqual([orgId, null]);
		expect(await titles({ ...ANY, query: word })).toEqual([`${word} ours`]);
	});

	/** 150 words, one parameter each, would be more than a statement binds on D1 (100). */
	it("finds by a query of more words than one statement binds", async () => {
		const word = newWord();
		await questions.upsert([newQuestion({ title: `${word} two sum` })]);

		const query = times(150, (n) => (n % 2 === 0 ? word : "sum")).join(" ");

		expect(await titles({ ...ANY, query })).toEqual([`${word} two sum`]);
	});

	it("summarizes each, without its statement or solution", async () => {
		const word = newWord();
		await questions.upsert([newQuestion({ title: word })]);

		expect((await questions.list(null, { ...ANY, query: word })).questions).toEqual([
			{
				id: expect.any(String),
				orgId: null,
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
			newQuestion({ title: `${word} two sum`, tags: [topic] }),
			newQuestion({ title: `${word} three sum`, difficulty: "medium", tags: [topic] }),
			newQuestion({ title: `${word} two pointers`, difficulty: "hard" }),
		]);

		expect(await titles({ ...ANY, query: `${word} sum two` })).toEqual([`${word} two sum`]);
		const medium = await questions.list(null, { ...ANY, query: word, topic, difficulty: "medium" });
		expect(medium.questions.map(({ title }) => title)).toEqual([`${word} three sum`]);
		expect(medium).toMatchObject({ total: 1, counts: { easy: 1, medium: 1, hard: 0 } });
	});

	it("pages through the matches, and shows the last page for one past it", async () => {
		const word = newWord();
		const many = Array.from({ length: QUESTIONS_PER_PAGE + 1 }, (_, index) =>
			newQuestion({ number: String(index + 1), title: `${word} ${index + 1}` }),
		);
		await questions.upsert(many);

		const first = await questions.list(null, { ...ANY, query: word });
		expect(first).toMatchObject({ total: QUESTIONS_PER_PAGE + 1, page: 1, pages: 2 });
		expect(first.questions).toHaveLength(QUESTIONS_PER_PAGE);
		const past = await questions.list(null, { ...ANY, query: word, page: 9 });
		expect(past).toMatchObject({ page: 2, pages: 2 });
		expect(past.questions.map(({ title }) => title)).toEqual([`${word} ${QUESTIONS_PER_PAGE + 1}`]);
	});

	it("gives one empty page when nothing matches", async () => {
		expect(await questions.list(null, { ...ANY, query: newWord() })).toEqual({
			questions: [],
			total: 0,
			page: 1,
			pages: 1,
			counts: { easy: 0, medium: 0, hard: 0 },
		});
	});
});

/**
 * Every question a search finds for the organization, walked a page of `limit` at a time from
 * the first, following each page's cursor: the titles of each page, in order.
 */
async function walked(orgId: OrgId, query: string, limit: number): Promise<string[][]> {
	const pages: string[][] = [];
	let after: string | null = null;
	do {
		const page: Page<QuestionSummary> = await questions.search({
			orgId,
			filters: { query, difficulty: null, topic: null },
			limit,
			after,
		});
		pages.push(page.items.map(({ title }) => title));
		after = page.next;
	} while (after !== null);
	return pages;
}

describe("Questions.search", () => {
	it("pages in list()'s order, by number (10 after 9), custom ones last, each once", async () => {
		const word = newWord();
		await questions.upsert([
			newQuestion({ number: "10", title: `${word} ten` }),
			newQuestion({ source: "custom", number: null, title: `${word} custom` }),
			newQuestion({ number: "9", title: `${word} nine` }),
			newQuestion({ number: "2", title: `${word} two` }),
		]);

		expect(await walked(newOrgId(), word, 3)).toEqual([
			[`${word} two`, `${word} nine`, `${word} ten`],
			[`${word} custom`],
		]);
	});

	it("pages the organization's own copies first, through to ours", async () => {
		const orgId = newOrgId();
		const word = newWord();
		await questions.upsert([newQuestion({ title: `${word} ours` })]);
		const [question] = (
			await questions.search({
				orgId,
				filters: { query: word, difficulty: null, topic: null },
				limit: 1,
				after: null,
			})
		).items;
		if (question === undefined) throw new Error("ours should be found");
		const job = await draftAsking(orgId, question.id);
		await edit({ orgId, jobId: job.id }, { title: `${word} theirs` });

		expect(await walked(orgId, word, 1)).toEqual([[`${word} theirs`], [`${word} ours`]]);
	});

	it("refuses a cursor that is not one of its own", async () => {
		await expect(
			questions.search({
				orgId: newOrgId(),
				filters: { query: "", difficulty: null, topic: null },
				limit: 1,
				after: encodeCursor({ updatedAt: 1, id: crypto.randomUUID() }),
			}),
		).rejects.toThrow(CursorError);
	});
});

describe("Questions.topics", () => {
	it("lists every topic once, alphabetically", async () => {
		const topic = newWord();
		await questions.upsert([
			newQuestion({ tags: [topic, "Array"] }),
			newQuestion({ tags: [topic] }),
		]);

		const topics = await questions.topics();

		expect(topics.filter((each) => each === topic)).toHaveLength(1);
		expect(topics).toEqual([...topics].sort());
	});

	it("leaves out a topic only our drafts have", async () => {
		const topic = newWord();
		await ours.create({ title: "Unfinished", tags: [topic] });

		expect(await questions.topics()).not.toContain(topic);
	});
});

describe("Questions.restore", () => {
	it("points the draft back at ours, and keeps the company's copy", async () => {
		const orgId = newOrgId();
		const ours = await ourQuestion();
		const draft = await draftAsking(orgId, ours.id);
		const copy = await companyCopy({ orgId, jobId: draft.id });

		expect(await questions.restore({ orgId, jobId: draft.id })).toEqual(ours);
		expect(await jobs.readOrgJob(orgId, draft.id)).toMatchObject({ questionId: ours.id });
		expect(await questions.get(orgId, copy.id)).toMatchObject({ title: "Ours now" });
	});

	it("returns null for one of ours and for a published job", async () => {
		const orgId = newOrgId();
		const ours = await ourQuestion();
		const draft = await draftAsking(orgId, ours.id);
		const copy = await companyCopy({ orgId, jobId: (await draftAsking(orgId, ours.id)).id });
		const open = await publishedAsking(orgId, copy.id);

		for (const { id } of [draft, open])
			expect(await questions.restore({ orgId, jobId: id })).toBeNull();
	});

	it("keeps the company's copy once ours is no longer published", async () => {
		const orgId = newOrgId();
		const question = await ourQuestion();
		const draft = await draftAsking(orgId, question.id);
		const copy = await companyCopy({ orgId, jobId: draft.id });
		await ours.unpublish(question.id);

		expect(await questions.restore({ orgId, jobId: draft.id })).toBeNull();
		expect(await jobs.readOrgJob(orgId, draft.id)).toMatchObject({ questionId: copy.id });
	});
});

describe("the questions table", () => {
	it("keeps ours and a company's copy each to its own columns", async () => {
		const ours = await ourQuestion();
		const now = Date.now();
		const row = {
			title: "Two Sum",
			difficulty: "easy" as const,
			tags: "[]",
			statement: "Given an array",
			createdAt: now,
			updatedAt: now,
		};
		const copy = { orgId: newOrgId(), createdBy: newUserId(), basedOn: ours.id };
		const rejected = [
			{},
			{ source: "leetcode" as const, sourceId: "two-sum", createdBy: newUserId() },
			{ ...copy, basedOn: null },
			{ ...copy, source: "leetcode" as const },
			{ ...copy, number: "1" },
		];

		await expect(
			db
				.insertInto("questions")
				.values({ ...row, ...copy, id: crypto.randomUUID() })
				.execute(),
		).resolves.toBeDefined();
		for (const columns of rejected)
			await expect(
				db
					.insertInto("questions")
					.values({ ...row, ...columns, id: crypto.randomUUID() })
					.execute(),
			).rejects.toThrow(/CHECK constraint failed/);
	});
});
