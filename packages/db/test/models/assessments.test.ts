import { companyCopy, curated, draftUsing, publishedUsing } from "@test/assessments";
import { newCuratedAssessment, newOrgId, newUserId } from "@test/fixtures";
import type { OrgId } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { db } from "@/db";
import { Assessments } from "@/models/assessments";
import { Jobs } from "@/models/jobs";

const assessments = new Assessments();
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

describe("Assessments.upsertCurated", () => {
	it("adds assessments every organization sees", async () => {
		const indexed = newCuratedAssessment();
		await assessments.upsertCurated([indexed]);

		expect(await assessments.get(newOrgId(), indexed.id)).toMatchObject({
			...indexed,
			orgId: null,
			createdBy: null,
			basedOn: null,
		});
	});

	it("updates an assessment indexed before, keeping its createdAt", async () => {
		const indexed = newCuratedAssessment();
		await assessments.upsertCurated([indexed]);
		const orgId = newOrgId();
		const first = await assessments.get(orgId, indexed.id);

		await assessments.upsertCurated([{ ...indexed, quality: 5, tags: ["money"] }]);

		expect(await assessments.get(orgId, indexed.id)).toMatchObject({
			quality: 5,
			tags: ["money"],
			createdAt: first?.createdAt,
		});
	});

	it("never overwrites an organization's assessment with the same id", async () => {
		const orgId = newOrgId();
		const own = await fromScratch(orgId);

		await assessments.upsertCurated([{ ...newCuratedAssessment(), id: own.id }]);

		expect(await assessments.get(orgId, own.id)).toEqual(own);
	});

	it("indexes nothing for no assessments", async () => {
		await expect(assessments.upsertCurated([])).resolves.toBeUndefined();
	});

	it("keeps each kind to its own columns", async () => {
		const now = Date.now();
		const row = { title: "Quiz", focus: "SQL", createdAt: now, updatedAt: now };
		const company = { orgId: newOrgId(), createdBy: newUserId() };
		const rejected = [
			{ url: "https://github.com/acme/quiz" },
			{ orgId: newOrgId() },
			{ ...company, quality: 4 },
			{ ...company, url: "https://github.com/acme/quiz" },
		];

		for (const columns of rejected)
			await expect(
				db
					.insertInto("assessments")
					.values({ ...row, ...columns, id: crypto.randomUUID() })
					.execute(),
			).rejects.toThrow(/CHECK constraint failed/);
	});
});
