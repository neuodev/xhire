import { newQuestion, newWord } from "@test/fixtures";
import { companyCopy, draftAsking, publishedAsking } from "@test/questions";
import { ourQuestion } from "@test/seed";
import { newOrgId, newQuestionId } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { Questions } from "@/models/questions";
import { CuratedQuestions } from "@/models/questions/curated";
import type { CuratedQuestionFilters, CuratedQuestionPatch } from "@/schemas/questions";

const questions = new Questions();
const ours = new CuratedQuestions();

/** Everything publishing needs. */
const COMPLETE = {
	title: "Merge overlapping bookings",
	statement: "Given a list of `[start, end]` bookings, merge the ones that overlap.",
	difficulty: "medium",
} satisfies CuratedQuestionPatch;

/** No filter, on the first page, as the list opens. */
const ANY: CuratedQuestionFilters = {
	query: "",
	status: null,
	difficulty: null,
	topic: null,
	page: 1,
};

/** A published custom question of ours, titled with a word no other test uses. */
async function published(changes: CuratedQuestionPatch = {}) {
	const draft = await ours.create({ ...COMPLETE, title: newWord(), ...changes });
	const result = await ours.publish(draft.id);
	if (!result?.published) throw new Error("the question should have been published");
	return result.question;
}

describe("CuratedQuestions.create and update", () => {
	it("creates a custom draft with what the patch sets, empty otherwise, marked edited", async () => {
		const draft = await ours.create({ title: "Bookings", tags: ["Array", "Array", "Sorting"] });

		expect(draft).toEqual({
			id: expect.any(String),
			orgId: null,
			createdBy: null,
			basedOn: null,
			source: "custom",
			sourceId: draft.id,
			number: null,
			status: "draft",
			editedAt: expect.any(Number),
			title: "Bookings",
			difficulty: null,
			tags: ["Array", "Sorting"],
			statement: "",
			solution: null,
			createdAt: expect.any(Number),
			updatedAt: expect.any(Number),
		});
		expect(await ours.get(draft.id)).toEqual(draft);
	});

	it("changes what an edit sets, keeps the rest, and marks one indexed from LeetCode edited", async () => {
		const question = await ourQuestion();

		const edited = await ours.update(question.id, {
			difficulty: "hard",
			tags: ["Prefix Sum"],
			solution: "## Approach 2",
		});

		expect(edited).toMatchObject({
			title: question.title,
			statement: question.statement,
			difficulty: "hard",
			tags: ["Prefix Sum"],
			solution: "## Approach 2",
			editedAt: expect.any(Number),
		});
	});

	it("clears the solution an edit empties", async () => {
		const question = await ourQuestion();

		expect(await ours.update(question.id, { solution: " " })).toMatchObject({ solution: null });
	});

	it("returns one of ours as it is for an edit that sets nothing", async () => {
		const question = await ourQuestion();

		expect(await ours.update(question.id, {})).toMatchObject({ editedAt: null });
	});

	it("never empties a published one's text, as a draft's may be", async () => {
		const question = await published();
		const draft = await ours.create({ title: "Bookings" });

		expect(await ours.update(question.id, { title: "" })).toBeNull();
		expect(await ours.update(question.id, { statement: "" })).toBeNull();
		expect(await ours.get(question.id)).toMatchObject({ title: question.title });
		expect(await ours.update(draft.id, { title: "" })).toMatchObject({ title: "" });
	});

	it("returns null for a company's question and for no question", async () => {
		const orgId = newOrgId();
		const copy = await companyCopy({
			orgId,
			jobId: (await draftAsking(orgId, (await ourQuestion()).id)).id,
		});

		expect(await ours.update(copy.id, { title: "Ours" })).toBeNull();
		expect(await ours.update(newQuestionId(), { title: "Ours" })).toBeNull();
		expect(await ours.get(copy.id)).toBeNull();
	});
});

describe("CuratedQuestions.publish and unpublish", () => {
	it("says what a draft lacks, in the editor's order", async () => {
		const draft = await ours.create({ title: "Bookings" });

		expect(await ours.publish(draft.id)).toEqual({
			published: false,
			missing: ["statement", "difficulty"],
		});
	});

	it("puts a complete draft in every organization's library", async () => {
		const question = await published();

		expect(question.status).toBe("published");
		const listed = await questions.list(newOrgId(), {
			query: question.title,
			difficulty: null,
			topic: null,
			page: 1,
		});
		expect(listed.questions.map(({ id }) => id)).toEqual([question.id]);
	});

	it("publishes once when two calls race", async () => {
		const draft = await ours.create(COMPLETE);

		const results = await Promise.all([ours.publish(draft.id), ours.publish(draft.id)]);

		expect(results.filter((result) => result?.published === true)).toHaveLength(1);
		expect(results.filter((result) => result === null)).toHaveLength(1);
	});

	it("leaves a published one as it is", async () => {
		const question = await published();

		expect(await ours.publish(question.id)).toEqual({ published: true, question });
	});

	it("returns null for no question", async () => {
		expect(await ours.publish(newQuestionId())).toBeNull();
	});

	it("takes a published one back to a draft, once", async () => {
		const question = await published();

		expect(await ours.unpublish(question.id)).toMatchObject({ status: "draft" });
		expect(await ours.unpublish(question.id)).toBeNull();
	});
});

describe("CuratedQuestions.remove", () => {
	it("deletes a draft nothing uses", async () => {
		const draft = await ours.create({ title: "Mistake" });

		expect(await ours.remove(draft.id)).toBe(true);
		expect(await ours.get(draft.id)).toBeNull();
	});

	it("keeps a published one, a draft a job uses, and one a company copied", async () => {
		const [kept, used, copied] = await Promise.all([ourQuestion(), ourQuestion(), ourQuestion()]);
		const orgId = newOrgId();
		await draftAsking(orgId, used.id);
		await companyCopy({ orgId, jobId: (await draftAsking(orgId, copied.id)).id });
		await ours.unpublish(used.id);
		await ours.unpublish(copied.id);

		for (const { id } of [kept, used, copied]) {
			expect(await ours.remove(id)).toBe(false);
			expect(await ours.get(id)).not.toBeNull();
		}
	});
});

describe("CuratedQuestions.list", () => {
	it("lists ours matching every word, by number, custom ones last, with each status's count", async () => {
		const word = newWord();
		await questions.upsert([
			newQuestion({ number: "10", title: `${word} ten` }),
			newQuestion({ number: "2", title: `${word} two` }),
		]);
		const draft = await ours.create({ title: `${word} bookings`, tags: ["Sorting"] });

		const all = await ours.list({ ...ANY, query: word });

		expect(all.questions.map(({ title }) => title)).toEqual([
			`${word} two`,
			`${word} ten`,
			`${word} bookings`,
		]);
		expect(all).toMatchObject({ total: 3, page: 1, pages: 1, counts: { draft: 1, published: 2 } });
		expect(all.questions.at(-1)).toEqual({
			id: draft.id,
			number: null,
			title: `${word} bookings`,
			difficulty: null,
			tags: ["Sorting"],
			status: "draft",
		});
	});

	it("counts each status among the rest of the filters, whichever status is picked", async () => {
		const word = newWord();
		const topic = newWord();
		await ours.create({ title: `${word} untagged draft` });
		const draft = await ours.create({ title: `${word} tagged draft`, tags: [topic] });
		await published({ title: `${word} tagged`, tags: [topic] });

		const drafts = await ours.list({ ...ANY, query: word, topic, status: "draft" });

		expect(drafts.questions.map(({ id }) => id)).toEqual([draft.id]);
		expect(drafts).toMatchObject({ total: 1, counts: { draft: 1, published: 1 } });
	});

	it("narrows by difficulty, and lists no company's question", async () => {
		const word = newWord();
		const hard = await ours.create({ title: word, difficulty: "hard" });
		await ours.create({ title: word, difficulty: "easy" });
		const source = await published({ title: `${word} source` });
		const orgId = newOrgId();
		await companyCopy({ orgId, jobId: (await draftAsking(orgId, source.id)).id });

		const list = await ours.list({ ...ANY, query: word, difficulty: "hard" });

		expect(list.questions.map(({ id }) => id)).toEqual([hard.id]);
	});

	it("shows the last page for a page past it", async () => {
		const word = newWord();
		await ours.create({ title: word });

		expect(await ours.list({ ...ANY, query: word, page: 9 })).toMatchObject({ page: 1, pages: 1 });
	});
});

describe("CuratedQuestions.topics", () => {
	it("lists every topic of ours once, drafts' included, alphabetically", async () => {
		const topic = newWord();
		await ours.create({ title: "Unfinished", tags: [topic] });
		await ours.create({ title: "Unfinished too", tags: [topic] });

		const topics = await ours.topics();

		expect(topics.filter((each) => each === topic)).toHaveLength(1);
		expect(topics).toEqual([...topics].sort());
	});
});

describe("CuratedQuestions.usage", () => {
	it("counts the drafts using one of ours and the published jobs with a copy of it", async () => {
		const question = await ourQuestion();
		await draftAsking(newOrgId(), question.id);
		await publishedAsking(newOrgId(), question.id);

		expect(await ours.usage(question.id)).toEqual({ drafts: 1, published: 1 });
	});

	it("counts nothing for one no job uses", async () => {
		const draft = await ours.create({ title: "Unused" });

		expect(await ours.usage(draft.id)).toEqual({ drafts: 0, published: 0 });
	});
});
