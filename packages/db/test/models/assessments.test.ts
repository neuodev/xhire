import { companyCopy, curated, draftUsing, publishedUsing } from "@test/assessments";
import { newOrgId, newUserId } from "@test/fixtures";
import type { OrgId } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { db } from "@/db";
import { Assessments } from "@/models/assessments";
import { Curated } from "@/models/assessments/curated";
import { Jobs } from "@/models/jobs";

const assessments = new Assessments();
const ours = new Curated();
const jobs = new Jobs();

/** A company's assessment made from scratch in the organization. */
function fromScratch(orgId: OrgId, title = "Own") {
	return assessments.create({ orgId, createdBy: newUserId(), title, focus: title });
}

describe("Assessments.create", () => {
	it("creates a company's assessment made by the recruiter", async () => {
		const orgId = newOrgId();
		const createdBy = newUserId();
		const assessment = await assessments.create({
			orgId,
			createdBy,
			title: "Backend take-home",
			focus: "Go concurrency and API design",
		});

		expect(assessment).toMatchObject({
			orgId,
			createdBy,
			basedOn: null,
			url: null,
			title: "Backend take-home",
			instructions: null,
			durationMinutes: null,
		});
		expect(assessment.createdAt).toBe(assessment.updatedAt);
	});

	it("rejects a non-positive duration", async () => {
		await expect(
			assessments.create({
				orgId: newOrgId(),
				createdBy: newUserId(),
				title: "Quiz",
				focus: "SQL",
				durationMinutes: 0,
			}),
		).rejects.toThrow(/CHECK constraint failed/);
	});
});

describe("Assessments.get and library", () => {
	it("shows an organization its own assessments and the curated ones, never another's", async () => {
		const mine = newOrgId();
		const own = await fromScratch(mine);
		const indexed = await curated();
		const other = await fromScratch(newOrgId(), "Other");

		expect(await assessments.get(mine, own.id)).toEqual(own);
		expect(await assessments.get(mine, indexed.id)).toMatchObject({ id: indexed.id });
		expect(await assessments.get(mine, other.id)).toBeNull();

		const ids = (await assessments.library(mine)).map((assessment) => assessment.id);
		expect(ids).toContain(own.id);
		expect(ids).toContain(indexed.id);
		expect(ids).not.toContain(other.id);
	});

	it("lists no draft of ours, and reads one only while a job or copy uses it", async () => {
		const orgId = newOrgId();
		const draft = await ours.create({ title: "Unfinished" });
		const taken = await curated();
		const copied = await curated();
		const job = await draftUsing(orgId, taken.id);
		await companyCopy({ orgId, jobId: (await draftUsing(orgId, copied.id)).id });
		await ours.unpublish(taken.id);
		await ours.unpublish(copied.id);

		const ids = (await assessments.library(orgId)).map((assessment) => assessment.id);
		expect(ids).not.toContain(draft.id);
		expect(ids).not.toContain(taken.id);
		expect(await jobs.get(orgId, job.id)).toMatchObject({ assessmentId: taken.id });
		expect(await assessments.get(orgId, taken.id)).toMatchObject({ status: "draft" });
		expect(await assessments.get(orgId, copied.id)).toMatchObject({ status: "draft" });
		expect(await assessments.get(orgId, draft.id)).toBeNull();
		expect(await assessments.get(newOrgId(), taken.id)).toBeNull();
	});

	it("lists the organization's own first, then the curated ones, each newest first", async () => {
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
			orgId,
			createdBy: own.createdBy,
			title: own.title,
			focus: own.focus,
			durationMinutes: null,
			category: null,
			difficulty: null,
			tags: null,
			quality: null,
		});
	});
});

describe("Assessments.restore", () => {
	it("points the draft back at the curated one, and keeps the company's", async () => {
		const orgId = newOrgId();
		const source = await curated();
		const draft = await draftUsing(orgId, source.id);
		const copy = await companyCopy({ orgId, jobId: draft.id });

		expect(await assessments.restore({ orgId, jobId: draft.id })).toMatchObject({ id: source.id });
		expect(await jobs.get(orgId, draft.id)).toMatchObject({ assessmentId: source.id });
		expect(await assessments.get(orgId, copy.id)).toMatchObject({ title: "Ours now" });
	});

	it("returns null for a curated assessment, one made from scratch, and a published job", async () => {
		const orgId = newOrgId();
		const source = await curated();
		const scratch = await fromScratch(orgId);
		const copy = await companyCopy({ orgId, jobId: (await draftUsing(orgId, source.id)).id });
		const drafts = await Promise.all([source.id, scratch.id].map((id) => draftUsing(orgId, id)));
		const open = await publishedUsing(orgId, copy.id);

		for (const { id } of [...drafts, open])
			expect(await assessments.restore({ orgId, jobId: id })).toBeNull();
	});
});

describe("the assessments table", () => {
	it("keeps each kind to its own columns, and a published one of ours complete", async () => {
		const now = Date.now();
		const row = { title: "Quiz", focus: "SQL", createdAt: now, updatedAt: now };
		const company = { orgId: newOrgId(), createdBy: newUserId() };
		const draft = { tags: "[]", rubric: "[]", dataFiles: "[]", status: "draft" as const };
		const rejected = [
			{ url: "https://github.com/acme/quiz" },
			{ orgId: newOrgId() },
			{ ...company, quality: 4 },
			{ ...company, url: "https://github.com/acme/quiz" },
			{ ...company, status: "draft" as const },
			{ ...draft, status: null },
			{ ...draft, status: "published" as const },
			{ ...draft, slug: "quiz" },
			{ ...draft, dataFiles: '["data/sales.csv"]' },
		];

		await expect(
			db
				.insertInto("assessments")
				.values({ ...row, ...draft, id: crypto.randomUUID() })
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
