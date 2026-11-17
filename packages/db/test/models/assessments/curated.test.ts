import { curated, customCopy, draftUsing, publishedUsing } from "@test/assessments";
import { newCuratedAssessment, newOrgId, newUserId, newWord } from "@test/fixtures";
import { newAssessmentId } from "@xhire/common";
import { times } from "remeda";
import { describe, expect, it } from "vitest";

import { Assessments } from "@/models/assessments";
import type { CuratedFilters, CuratedPatch } from "@/schemas/assessments";

const assessments = new Assessments();
const ours = assessments.curated;

/** Everything publishing needs. */
const COMPLETE = {
	title: "Rate limiter",
	focus: "Per-client limits on a REST API",
	instructions: "## Build\n\nLimit each client to 10 requests a second.",
	rubric: ["Returns 429 once a client goes over its limit"],
	category: "backend",
	difficulty: "medium",
	durationMinutes: 240,
	quality: 4,
} satisfies CuratedPatch;

/** No filter, as the list opens. */
const ANY: CuratedFilters = { query: "", status: null, category: null, difficulty: null };

describe("Curated.add", () => {
	it("adds published assessments every organization sees", async () => {
		const { levels, ...indexed } = newCuratedAssessment();
		await ours.add([{ ...indexed, levels }]);

		expect(await assessments.readOrgAssessment(newOrgId(), indexed.id)).toEqual({
			...indexed,
			kind: "curated",
			status: "published",
			orgId: null,
			createdBy: null,
			basedOn: null,
			createdAt: expect.any(Number),
			updatedAt: expect.any(Number),
		});
	});

	it("leaves one already there as it is, keeping our admins' edits", async () => {
		const indexed = newCuratedAssessment();
		expect(await ours.add([indexed])).toBe(1);
		await ours.update(indexed.id, { title: "Edited by us" });

		expect(await ours.add([{ ...indexed, quality: 5 }])).toBe(0);
		expect(await ours.readCurated(indexed.id)).toMatchObject({ title: "Edited by us", quality: 4 });
	});

	it("refuses a new one in a folder another holds", async () => {
		const indexed = newCuratedAssessment();
		await ours.add([indexed]);

		await expect(ours.add([{ ...newCuratedAssessment(), slug: indexed.slug }])).rejects.toThrow(
			/UNIQUE constraint failed/,
		);
	});

	it.each([
		["no folder", { slug: "" }],
		["no title", { title: "" }],
		["no focus", { focus: "" }],
		["no instructions", { instructions: "" }],
		["no checks", { rubric: [] }],
		["a time not in whole hours", { durationMinutes: 90 }],
		["a quality off the scale", { quality: 6 }],
	])("refuses one with %s, and stores nothing", async (_, fields) => {
		const indexed = { ...newCuratedAssessment(), ...fields };

		await expect(ours.add([indexed])).rejects.toThrow();
		expect(await ours.readCurated(indexed.id)).toBeNull();
	});

	it("never overwrites a custom one with the same id", async () => {
		const orgId = newOrgId();
		const own = await assessments.create({ orgId, createdBy: newUserId(), title: "O", focus: "O" });

		await ours.add([{ ...newCuratedAssessment(), id: own.id }]);

		expect(await assessments.readOrgAssessment(orgId, own.id)).toEqual(own);
	});

	it("adds nothing for no assessments", async () => {
		expect(await ours.add([])).toBe(0);
	});
});

describe("Curated.create and update", () => {
	it("creates a curated draft with what the patch sets, empty otherwise", async () => {
		const draft = await ours.create({ title: "Webhook delivery", tags: ["queues"] });

		expect(draft).toMatchObject({
			kind: "curated",
			status: "draft",
			slug: null,
			url: null,
			title: "Webhook delivery",
			focus: "",
			instructions: null,
			category: null,
			quality: null,
			tags: ["queues"],
			rubric: [],
		});
	});

	it("changes what an edit sets and keeps the rest", async () => {
		const draft = await ours.create({ title: "Webhook delivery" });

		const edited = await ours.update(draft.id, {
			category: "backend",
			tags: ["queues", "idempotency"],
			rubric: ["Signs each call"],
		});

		expect(edited).toMatchObject({
			title: "Webhook delivery",
			category: "backend",
			tags: ["queues", "idempotency"],
			rubric: ["Signs each call"],
		});
		expect(edited?.updatedAt).toBeGreaterThanOrEqual(draft.updatedAt);
	});

	it("returns a curated one as it is for an edit that sets nothing", async () => {
		const draft = await ours.create({ title: "Webhook delivery" });

		expect(await ours.update(draft.id, {})).toEqual(draft);
	});

	it("returns null for a custom one and for no assessment", async () => {
		const orgId = newOrgId();
		const own = await assessments.create({ orgId, createdBy: newUserId(), title: "O", focus: "O" });

		expect(await ours.update(own.id, { title: "Taken" })).toBeNull();
		expect(await ours.update(newAssessmentId(), { title: "Missing" })).toBeNull();
		expect(await assessments.readOrgAssessment(orgId, own.id)).toMatchObject({ title: "O" });
	});

	it("never empties a published one's text or checks, as a draft's may be", async () => {
		const published = await curated();
		const draft = await ours.create(COMPLETE);
		const emptied = { title: "", focus: "", instructions: "", rubric: [] } satisfies CuratedPatch;

		for (const [field, value] of Object.entries(emptied))
			expect(await ours.update(published.id, { [field]: value })).toBeNull();
		const { title, focus, instructions, rubric } = published;
		expect(await ours.readCurated(published.id)).toMatchObject({
			title,
			focus,
			instructions,
			rubric,
		});
		expect(await ours.update(draft.id, emptied)).toMatchObject(emptied);
	});
});

describe("Curated.publish and unpublish", () => {
	it("says what a draft lacks, in the editor's order", async () => {
		const draft = await ours.create({ title: "Webhook delivery" });

		expect(await ours.publish(draft.id)).toEqual({
			published: false,
			missing: [
				"focus",
				"instructions",
				"rubric",
				"category",
				"difficulty",
				"durationMinutes",
				"quality",
			],
		});
	});

	it("puts a complete draft in every organization's library", async () => {
		const draft = await ours.create(COMPLETE);

		expect(await ours.publish(draft.id)).toMatchObject({
			published: true,
			assessment: { id: draft.id, status: "published" },
		});
		const library = await assessments.listLibrary(newOrgId());
		expect(library.map(({ id }) => id)).toContain(draft.id);
	});

	it("publishes once when two calls race", async () => {
		const draft = await ours.create(COMPLETE);

		const results = await Promise.all([ours.publish(draft.id), ours.publish(draft.id)]);

		expect(results.filter((result) => result?.published === true)).toHaveLength(1);
		expect(results.filter((result) => result === null)).toHaveLength(1);
	});

	it("never publishes one an edit is emptying", async () => {
		const draft = await ours.create(COMPLETE);

		await Promise.all([ours.publish(draft.id), ours.update(draft.id, { title: "" })]);

		const stored = await ours.readCurated(draft.id);
		expect(stored?.status === "published" && stored.title === "").toBe(false);
	});

	it("leaves a published one as it is", async () => {
		const published = await curated();

		expect(await ours.publish(published.id)).toMatchObject({
			published: true,
			assessment: { id: published.id, status: "published" },
		});
	});

	it("returns null for a custom one and for no assessment", async () => {
		const own = await assessments.create({
			orgId: newOrgId(),
			createdBy: newUserId(),
			title: "O",
			focus: "O",
		});

		expect(await ours.publish(own.id)).toBeNull();
		expect(await ours.publish(newAssessmentId())).toBeNull();
	});

	it("takes a published one back to a draft, once", async () => {
		const published = await curated();

		expect(await ours.unpublish(published.id)).toMatchObject({ status: "draft" });
		expect(await ours.unpublish(published.id)).toBeNull();
	});
});

describe("Curated.remove", () => {
	it("deletes a draft nothing uses", async () => {
		const draft = await ours.create({ title: "Mistake" });

		expect(await ours.remove(draft.id)).toBe(true);
		expect(await ours.readCurated(draft.id)).toBeNull();
	});

	it("keeps a published one, a draft a job uses, and one a company copied", async () => {
		const published = await curated();
		const used = await curated();
		const copied = await curated();
		const orgId = newOrgId();
		await draftUsing(orgId, used.id);
		await customCopy({ orgId, jobId: (await draftUsing(orgId, copied.id)).id });
		await ours.unpublish(used.id);
		await ours.unpublish(copied.id);

		for (const { id } of [published, used, copied]) {
			expect(await ours.remove(id)).toBe(false);
			expect(await ours.readCurated(id)).not.toBeNull();
		}
	});
});

describe("Curated.list", () => {
	it("lists those matching every word, last changed first, with each status's count", async () => {
		const word = newWord();
		const first = await ours.create({ ...COMPLETE, title: `${word} rate limiter` });
		await ours.publish(first.id);
		const draft = await ours.create({ title: `${word} webhooks`, category: "frontend" });
		const last = await ours.create({ ...COMPLETE, title: `${word} cache`, category: "frontend" });
		await ours.publish(last.id);

		const all = await ours.list({ ...ANY, query: word });
		expect(all.assessments.map(({ id }) => id)).toEqual([last.id, draft.id, first.id]);
		expect(all.counts).toEqual({ draft: 1, published: 2 });
		expect(all.assessments.at(0)).toEqual({
			id: last.id,
			title: `${word} cache`,
			focus: COMPLETE.focus,
			status: "published",
			category: "frontend",
			difficulty: "medium",
			quality: 4,
			updatedAt: expect.any(Number),
		});

		const words = await ours.list({ ...ANY, query: `${word} rate limit` });
		expect(words.assessments.map(({ id }) => id)).toEqual([first.id]);

		/** 150 words, one parameter each, would be more than a statement binds on D1 (100). */
		const query = times(150, (n) => (n % 2 === 0 ? word : "rate")).join(" ");
		const long = await ours.list({ ...ANY, query });
		expect(long.assessments.map(({ id }) => id)).toEqual([first.id]);
	});

	it("counts each status among the rest of the filters, whichever status is picked", async () => {
		const word = newWord();
		await ours.create({ title: `${word} backend draft`, category: "backend" });
		const draft = await ours.create({ title: `${word} frontend draft`, category: "frontend" });
		const published = await ours.create({ ...COMPLETE, title: word, category: "frontend" });
		await ours.publish(published.id);

		const drafts = await ours.list({ ...ANY, query: word, category: "frontend", status: "draft" });

		expect(drafts.assessments.map(({ id }) => id)).toEqual([draft.id]);
		expect(drafts.counts).toEqual({ draft: 1, published: 1 });
	});

	it("narrows by level, and lists no custom one", async () => {
		const word = newWord();
		const hard = await ours.create({ title: word, difficulty: "hard" });
		await ours.create({ title: word, difficulty: "easy" });
		await assessments.create({
			orgId: newOrgId(),
			createdBy: newUserId(),
			title: word,
			focus: word,
		});

		const list = await ours.list({ ...ANY, query: word, difficulty: "hard" });

		expect(list.assessments.map(({ id }) => id)).toEqual([hard.id]);
	});
});

describe("Curated.usage", () => {
	it("counts the drafts using a curated one and the published jobs with it or a copy", async () => {
		const source = await curated();
		await draftUsing(newOrgId(), source.id);
		await publishedUsing(newOrgId(), source.id);

		expect(await ours.readUsage(source.id)).toEqual({ drafts: 1, published: 1 });
	});

	it("counts nothing for one no job uses", async () => {
		const draft = await ours.create({ title: "Unused" });

		expect(await ours.readUsage(draft.id)).toEqual({ drafts: 0, published: 0 });
	});
});
