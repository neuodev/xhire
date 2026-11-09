import { session, shownJob } from "@test/agent/fixtures";
import { asked, memoryDb } from "@test/db";
import { newQuestionId, type QuestionId } from "@xhire/common";
import { models } from "@xhire/db/node";
import { beforeAll, describe, expect, it } from "vitest";

import { createJob, getJob } from "@/agent/tools/jobs";
import { chooseQuestion, editQuestion, findQuestions } from "@/agent/tools/questions";

beforeAll(() => {
	memoryDb();
});

/** A recruiter's new draft, made through create-job as the agent makes one. */
async function draft() {
	const context = { session: session(), id: crypto.randomUUID() };
	const { output } = await createJob.run(context, {});
	return { context, jobId: output.jobId };
}

/** A recruiter's draft that has chosen one of ours, and that question's id. */
async function chosen() {
	const { context, jobId } = await draft();
	const id = await asked();
	await chooseQuestion.run(context, { jobId, questionId: id });
	return { context, jobId, id };
}

/**
 * `count` of ours whose titles share a word no other question has, numbered "1" to `count`, and
 * their ids, read in one page.
 */
async function sharing(word: string, count: number): Promise<QuestionId[]> {
	await models.questions.upsert(
		Array.from({ length: count }, (_, at) => ({
			source: "leetcode" as const,
			sourceId: crypto.randomUUID(),
			number: String(at + 1),
			title: `${word} ${at + 1}`,
			difficulty: "easy" as const,
			tags: ["Array"],
			statement: "Return the answer.",
			solution: null,
			templates: {},
		})),
	);
	const { items } = await models.questions.search({
		orgId: session().orgId,
		filters: { query: word, difficulty: null, topic: null },
		limit: count,
		after: null,
	});
	return items.map(({ id }) => id);
}

describe("find-questions", () => {
	it("finds questions by their title's words and difficulty, without their statements", async () => {
		const { context } = await draft();
		const id = await asked();
		const question = await models.questions.get(null, id);
		if (question === null) throw new Error("the question should be indexed");
		const find = async (difficulty?: "hard") =>
			(await findQuestions.run(context, { query: question.title, difficulty })).output;

		expect(await find()).toEqual({
			questions: [
				{ id, title: question.title, difficulty: "medium", topics: ["Array"], company: false },
			],
			next: null,
		});
		expect(await find("hard")).toEqual({ questions: [], next: null });
	});

	it("pages on from each page's cursor, every question once, by number (10 after 9)", async () => {
		const { context } = await draft();
		const word = crypto.randomUUID().slice(0, 8);
		const ids = await sharing(word, 13);
		const find = async (after?: string) =>
			(await findQuestions.run(context, { query: word, after })).output;

		const first = await find();
		if (first.next === null) throw new Error("13 questions should take two pages");
		const second = await find(first.next);

		expect(first.questions).toHaveLength(10);
		expect(second.next).toBeNull();
		expect([...first.questions, ...second.questions].map(({ id }) => id)).toEqual(ids);
		expect(first.questions.map(({ title }) => title).at(-1)).toBe(`${word} 10`);
		await expect(find(btoa("{"))).rejects.toThrow("Not a cursor of this list");
	});
});

describe("choose-question", () => {
	it("makes the question the draft's, telling the model only that it did", async () => {
		const { context, jobId } = await draft();
		const id = await asked();

		const reply = await chooseQuestion.run(context, { jobId, questionId: id });
		const { question } = (await getJob.run(context, { jobId })).output;

		expect(reply.output).toEqual({ ok: true });
		expect(shownJob(reply).id).toBe(jobId);
		expect(question).toMatchObject({ id, statement: expect.stringContaining("subarray") });
		expect(question).not.toHaveProperty("solution");
	});

	it("refuses a question that does not exist, and another organisation's job", async () => {
		const { context, jobId } = await draft();
		const stranger = { session: session(), id: crypto.randomUUID() };

		await expect(
			chooseQuestion.run(context, { jobId, questionId: newQuestionId() }),
		).rejects.toThrow("No such question");
		await expect(
			chooseQuestion.run(stranger, { jobId, questionId: await asked() }),
		).rejects.toThrow("no longer a draft");
	});
});

describe("edit-question", () => {
	it("edits ours as the company's own copy, showing the page what changed", async () => {
		const { context, jobId, id } = await chosen();

		const reply = await editQuestion.run(context, {
			jobId,
			edits: [{ field: "statement", old: "largest", new: "smallest" }],
		});
		const { question } = (await getJob.run(context, { jobId })).output;

		expect(reply.output).toEqual({ ok: true });
		expect(reply.display).toMatchObject({
			changes: {
				statement: [
					[
						{
							kind: "removed",
							text: "Given an array of integers `nums`, return the largest sum of a subarray.",
						},
						{
							kind: "added",
							text: "Given an array of integers `nums`, return the smallest sum of a subarray.",
						},
					],
				],
			},
		});
		expect(question).toMatchObject({ company: true });
		expect(question?.id).not.toBe(id);
		expect((await models.questions.get(null, id))?.statement).toContain("largest");
	});

	it("refuses a draft with no question, and saves nothing when an edit does not apply", async () => {
		const empty = await draft();
		const { context, jobId, id } = await chosen();

		await expect(
			editQuestion.run(empty.context, { jobId: empty.jobId, title: "X" }),
		).rejects.toThrow("choose one first");
		await expect(
			editQuestion.run(context, { jobId, edits: [{ field: "title", old: "Two Sum", new: "X" }] }),
		).rejects.toThrow("not in the title");
		expect(await models.jobs.readOrgJob(context.session.orgId, jobId)).toMatchObject({
			questionId: id,
		});
	});
});
