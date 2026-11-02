import { curated, customCopy, draftUsing, publishedUsing } from "@test/assessments";
import { newCuratedAssessment, newOrgId, newUserId, newWord } from "@test/fixtures";
import type { OrgId } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { CursorError } from "@/cursor";
import { db } from "@/db";
import { Assessments } from "@/models/assessments";
import { Jobs } from "@/models/jobs";
import type { AssessmentSummary } from "@/schemas/assessments";
import type { Page } from "@/schemas/page";

/** The model under test. */
const assessments = new Assessments();
/** The model that puts an assessment on a job. */
const jobs = new Jobs();

/** A custom assessment made from scratch in the organization. */
function fromScratch(orgId: OrgId, title = "Own") {
	return assessments.create({ orgId, createdBy: newUserId(), title, focus: title });
}

/** The titles a search finds for the organization, every page of `limit` read in order. */
async function searched(orgId: OrgId, query: string, limit: number): Promise<string[][]> {
	const pages: string[][] = [];
	let after: string | null = null;
	do {
		const page: Page<AssessmentSummary> = await assessments.search({ orgId, query, limit, after });
		pages.push(page.items.map(({ title }) => title));
		after = page.next;
	} while (after !== null);
	return pages;
}

describe("Assessments.search", () => {
	it("finds those holding every word, in any case, its own first, a page at a time", async () => {
		const orgId = newOrgId();
		const word = newWord();
		await fromScratch(orgId, `${word} first`);
		await fromScratch(orgId, `${word} second`);
		const ours = { ...newCuratedAssessment(), title: `${word} RATE limiter` };
		await assessments.curated.add([ours]);

		expect(await searched(orgId, `${word} rate`, 5)).toEqual([[`${word} RATE limiter`]]);
		expect((await searched(orgId, word, 2)).flat()).toHaveLength(3);
		expect((await searched(orgId, word, 2)).flat().at(-1)).toBe(`${word} RATE limiter`);
		expect(await searched(newOrgId(), word, 5)).toEqual([[`${word} RATE limiter`]]);
	});

	it("pages on past a curated one", async () => {
		const orgId = newOrgId();
		const word = newWord();
		const titles = [`${word} first`, `${word} second`];
		await assessments.curated.add(titles.map((title) => ({ ...newCuratedAssessment(), title })));

		const pages = await searched(orgId, word, 1);

		expect(pages).toHaveLength(2);
		expect(pages.flat()).toEqual(expect.arrayContaining(titles));
	});

	it("refuses a cursor that is not one of its own", async () => {
		await expect(
			assessments.search({ orgId: newOrgId(), query: "", limit: 1, after: btoa("{}") }),
		).rejects.toThrow(CursorError);
	});
});

describe("Assessments.curated.add", () => {
	it("adds one with a folder and no source", async () => {
		const assessment = { ...newCuratedAssessment(), url: null };

		expect(await assessments.curated.add([assessment])).toBe(1);
		expect(await assessments.curated.get(assessment.id)).toMatchObject({
			slug: assessment.slug,
			url: null,
		});
	});
});

describe("Assessments.create", () => {
	it("creates a custom assessment made by the recruiter, with no tags or checks", async () => {
		const orgId = newOrgId();
		const createdBy = newUserId();
		const assessment = await assessments.create({
			orgId,
			createdBy,
			title: "Backend take-home",
			focus: "Go concurrency and API design",
		});

		expect(assessment).toMatchObject({
			kind: "custom",
			orgId,
			createdBy,
			basedOn: null,
			url: null,
			title: "Backend take-home",
			instructions: null,
			durationMinutes: null,
			tags: [],
			rubric: [],
		});
		expect(assessment.createdAt).toBe(assessment.updatedAt);
	});

	it("rejects a time that is not whole hours from 1 to 20", async () => {
		/** In minutes: none, 1.5 hours, and 21 hours. */
		for (const durationMinutes of [0, 90, 1260])
			await expect(
				assessments.create({
					orgId: newOrgId(),
					createdBy: newUserId(),
					title: "Quiz",
					focus: "SQL",
					durationMinutes,
				}),
			).rejects.toThrow(/CHECK constraint failed/);
	});
});

describe("Assessments.get and library", () => {
	it("shows an organization its custom ones and the curated ones, never another's", async () => {
		const mine = newOrgId();
		const own = await fromScratch(mine);
		const indexed = await curated();
		const other = await fromScratch(newOrgId(), "Other");

		expect(await assessments.get(mine, own.id)).toEqual(own);
		expect(await assessments.get(mine, indexed.id)).toMatchObject({
			id: indexed.id,
			kind: "curated",
		});
		expect(await assessments.get(mine, other.id)).toBeNull();

		const ids = (await assessments.library(mine)).map((assessment) => assessment.id);
		expect(ids).toContain(own.id);
		expect(ids).toContain(indexed.id);
		expect(ids).not.toContain(other.id);
	});

	it("lists no curated draft, and reads one only while a job uses it, not a copy", async () => {
		const orgId = newOrgId();
		const draft = await assessments.curated.create({ title: "Unfinished" });
		const taken = await curated();
		const copied = await curated();
		const job = await draftUsing(orgId, taken.id);
		await customCopy({ orgId, jobId: (await draftUsing(orgId, copied.id)).id });
		await assessments.curated.unpublish(taken.id);
		await assessments.curated.unpublish(copied.id);

		const ids = (await assessments.library(orgId)).map((assessment) => assessment.id);
		expect(ids).not.toContain(draft.id);
		expect(ids).not.toContain(taken.id);
		expect(await jobs.get(orgId, job.id)).toMatchObject({ assessmentId: taken.id });
		expect(await assessments.get(orgId, taken.id)).toMatchObject({ status: "draft" });
		expect(await assessments.get(orgId, copied.id)).toBeNull();
		expect(await assessments.get(orgId, draft.id)).toBeNull();
		expect(await assessments.get(newOrgId(), taken.id)).toBeNull();
	});

	it("lists the custom ones first, then the curated ones, each newest first", async () => {
		const orgId = newOrgId();
		const first = await fromScratch(orgId, "First");
		const indexed = await curated();
		const second = await fromScratch(orgId, "Second");

		const ids = (await assessments.library(orgId)).map((assessment) => assessment.id);
		expect(ids.slice(0, 2)).toEqual([second.id, first.id]);
		expect(ids.indexOf(indexed.id)).toBeGreaterThan(1);
	});

	it("summarizes each, without its instructions or rubric", async () => {
		const orgId = newOrgId();
		const own = await fromScratch(orgId);
		const library = await assessments.library(orgId);

		expect(library.find((assessment) => assessment.id === own.id)).toEqual({
			id: own.id,
			kind: "custom",
			title: own.title,
			focus: own.focus,
			durationMinutes: null,
			category: null,
			difficulty: null,
			tags: [],
			quality: null,
		});
	});
});

describe("Assessments.restore", () => {
	it("points the draft back at the curated one, and keeps the custom one", async () => {
		const orgId = newOrgId();
		const source = await curated();
		const draft = await draftUsing(orgId, source.id);
		const copy = await customCopy({ orgId, jobId: draft.id });

		expect(await assessments.restore({ orgId, jobId: draft.id })).toMatchObject({ id: source.id });
		expect(await jobs.get(orgId, draft.id)).toMatchObject({ assessmentId: source.id });
		expect(await assessments.get(orgId, copy.id)).toMatchObject({ title: "Ours now" });
	});

	it("returns null for a curated assessment, one made from scratch, and a published job", async () => {
		const orgId = newOrgId();
		const source = await curated();
		const scratch = await fromScratch(orgId);
		const copy = await customCopy({ orgId, jobId: (await draftUsing(orgId, source.id)).id });
		const drafts = await Promise.all([source.id, scratch.id].map((id) => draftUsing(orgId, id)));
		const open = await publishedUsing(orgId, copy.id);

		for (const { id } of [...drafts, open])
			expect(await assessments.restore({ orgId, jobId: id })).toBeNull();
	});
});

describe("the assessments table", () => {
	it("keeps each kind to its own columns, and a published curated one complete", async () => {
		const now = Date.now();
		const row = {
			title: "Quiz",
			focus: "SQL",
			tags: "[]",
			rubric: "[]",
			createdAt: now,
			updatedAt: now,
		};
		const draft = { kind: "curated" as const, status: "draft" as const };
		const custom = { kind: "custom" as const, orgId: newOrgId(), createdBy: newUserId() };
		const rejected = [
			{ ...draft, status: null },
			{ ...draft, status: "published" as const },
			{ ...draft, orgId: newOrgId() },
			{ ...draft, createdBy: newUserId() },
			{ ...draft, url: "https://github.com/acme/quiz" },
			{ ...custom, orgId: null },
			{ ...custom, createdBy: null },
			{ ...custom, status: "draft" as const },
			{ ...custom, quality: 4 },
			{ ...custom, url: "https://github.com/acme/quiz" },
		];

		for (const columns of [draft, { ...draft, slug: newWord() }, custom])
			await expect(
				db
					.insertInto("assessments")
					.values({ ...row, ...columns, id: crypto.randomUUID() })
					.execute(),
			).resolves.toBeDefined();
		for (const columns of rejected)
			await expect(
				db
					.insertInto("assessments")
					.values({ ...row, ...columns, id: crypto.randomUUID() })
					.execute(),
			).rejects.toThrow(/CHECK constraint failed/);
	});
});
