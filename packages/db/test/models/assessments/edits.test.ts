import { curated, customCopy, draftUsing, edit, publishedUsing } from "@test/assessments";
import { newOrgId, newUserId } from "@test/fixtures";
import type { AssessmentId } from "@xhire/common";
import { describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";

import { batch } from "@/db";
import { Assessments } from "@/models/assessments";
import { Jobs } from "@/models/jobs";
import { MAX_CHECK_LENGTH, MAX_CHECKS } from "@/schemas/assessments";

vi.mock("@/db", async (importOriginal) => {
	const db = await importOriginal<typeof import("@/db")>();
	return { ...db, batch: vi.fn(db.batch) };
});

const assessments = new Assessments();
const jobs = new Jobs();

describe("an edit to a draft's assessment", () => {
	it("makes a custom copy of a curated one, made by the recruiter", async () => {
		const orgId = newOrgId();
		const createdBy = newUserId();
		const source = await curated();
		const draft = await draftUsing(orgId, source.id);

		const copy = await assessments.edit({
			orgId,
			jobId: draft.id,
			createdBy,
			patch: { title: "Rate limiter", rubric: ["Returns 429", "Refills at 1/s"] },
		});

		expect(copy).toMatchObject({
			kind: "custom",
			orgId,
			createdBy,
			basedOn: source.id,
			title: "Rate limiter",
			focus: source.focus,
			instructions: source.instructions,
			category: source.category,
			tags: source.tags,
			rubric: ["Returns 429", "Refills at 1/s"],
		});
		expect(await jobs.readOrgJob(orgId, draft.id)).toMatchObject({ assessmentId: copy?.id });
		expect(await assessments.readOrgAssessment(orgId, source.id)).toMatchObject({
			title: source.title,
			rubric: source.rubric,
		});
	});

	it("changes a custom one only the draft uses in place", async () => {
		const orgId = newOrgId();
		const draft = await draftUsing(orgId, (await curated()).id);
		const copy = await customCopy({ orgId, jobId: draft.id });

		const edited = await edit({ orgId, jobId: draft.id }, { durationMinutes: 300 });

		expect(edited).toMatchObject({ id: copy.id, durationMinutes: 300, title: "Ours now" });
		expect(await jobs.readOrgJob(orgId, draft.id)).toMatchObject({ assessmentId: copy.id });
	});

	it.each([
		["a draft", draftUsing],
		["a published job", publishedUsing],
	])("copies a custom one %s also uses, which keeps it unchanged", async (_, using) => {
		const orgId = newOrgId();
		const source = await curated();
		const copy = await customCopy({ orgId, jobId: (await draftUsing(orgId, source.id)).id });
		const other = await using(orgId, copy.id);
		const draft = await draftUsing(orgId, copy.id);

		const fork = await edit({ orgId, jobId: draft.id }, { rubric: ["Returns 429"] });

		expect(fork).toMatchObject({ basedOn: source.id, title: "Ours now", rubric: ["Returns 429"] });
		expect(fork?.id).not.toBe(copy.id);
		expect(await jobs.readOrgJob(orgId, draft.id)).toMatchObject({ assessmentId: fork?.id });
		expect(await jobs.readOrgJob(orgId, other.id)).toMatchObject({ assessmentId: copy.id });
		expect(await assessments.readOrgAssessment(orgId, copy.id)).toMatchObject({
			rubric: source.rubric,
		});
	});

	it("copies nothing when it changes nothing", async () => {
		const orgId = newOrgId();
		const source = await curated();
		const draft = await draftUsing(orgId, source.id);

		expect(await edit({ orgId, jobId: draft.id }, {})).toMatchObject({
			id: source.id,
			kind: "curated",
		});
	});

	it("is rejected out of bounds, before anything is written", async () => {
		const orgId = newOrgId();
		const scope = { orgId, jobId: (await draftUsing(orgId, (await curated()).id)).id };
		const rejected = [
			{ durationMinutes: 20 },
			{ durationMinutes: 270 },
			{ durationMinutes: 1260 },
			{ title: "  " },
			{ rubric: ["x".repeat(MAX_CHECK_LENGTH + 1)] },
			{ rubric: Array.from({ length: MAX_CHECKS + 1 }, (_, index) => `Check ${index + 1}`) },
		];

		for (const patch of rejected) await expect(edit(scope, patch)).rejects.toThrow(ZodError);
	});

	it("gives up, returning null, when the draft's assessment keeps changing under it", async () => {
		const orgId = newOrgId();
		const [first, second] = await Promise.all([curated(), curated()]);
		const draft = await draftUsing(orgId, first.id);
		const actual = await vi.importActual<typeof import("@/db")>("@/db");
		const repointTo =
			(assessmentId: AssessmentId) => async (queries: Parameters<typeof batch>[0]) => {
				await jobs.update(orgId, draft.id, { assessmentId });
				return actual.batch(queries);
			};
		vi.mocked(batch).mockImplementationOnce(repointTo(second.id));
		vi.mocked(batch).mockImplementationOnce(repointTo(first.id));

		expect(await edit({ orgId, jobId: draft.id }, { title: "Lost" })).toBeNull();
		expect(await jobs.readOrgJob(orgId, draft.id)).toMatchObject({ assessmentId: first.id });
	});

	it("returns null for a published job, another organization's, and one with no assessment", async () => {
		const orgId = newOrgId();
		const { id } = await curated();
		const open = await publishedUsing(orgId, id);
		const other = await draftUsing(newOrgId(), id);
		const bare = await jobs.create(orgId, newUserId());

		for (const jobId of [open.id, other.id, bare.id])
			expect(await edit({ orgId, jobId }, { title: "Nope" })).toBeNull();
	});
});
