import { newOrgId, newUserId } from "@test/fixtures";
import { companyCopy, draftAsking, edit, publishedAsking } from "@test/questions";
import { ourQuestion } from "@test/seed";
import type { QuestionId } from "@xhire/common";
import { describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";

import { batch } from "@/db";
import { Jobs } from "@/models/jobs";
import { Questions } from "@/models/questions";
import { MAX_QUESTION_TITLE_LENGTH, MAX_STATEMENT_LENGTH } from "@/schemas/questions";

vi.mock("@/db", async (importOriginal) => {
	const db = await importOriginal<typeof import("@/db")>();
	return { ...db, batch: vi.fn(db.batch) };
});

const jobs = new Jobs();
const questions = new Questions();

describe("an edit to a draft's question", () => {
	it("makes the company's own copy of ours, made by the recruiter", async () => {
		const orgId = newOrgId();
		const createdBy = newUserId();
		const ours = await ourQuestion();
		const draft = await draftAsking(orgId, ours.id);

		const copy = await questions.edit({
			orgId,
			jobId: draft.id,
			createdBy,
			patch: { statement: "Given a **sorted** array" },
		});

		expect(copy).toMatchObject({
			orgId,
			createdBy,
			basedOn: ours.id,
			source: null,
			title: ours.title,
			difficulty: ours.difficulty,
			tags: ours.tags,
			statement: "Given a **sorted** array",
			solution: ours.solution,
		});
		expect(await jobs.readOrgJob(orgId, draft.id)).toMatchObject({ questionId: copy?.id });
		expect(await questions.get(orgId, ours.id)).toEqual(ours);
	});

	it("changes a company's copy only the draft uses in place", async () => {
		const orgId = newOrgId();
		const draft = await draftAsking(orgId, (await ourQuestion()).id);
		const copy = await companyCopy({ orgId, jobId: draft.id });

		const edited = await edit({ orgId, jobId: draft.id }, { statement: "Edited" });

		expect(edited).toMatchObject({ id: copy.id, statement: "Edited", title: "Ours now" });
		expect(await jobs.readOrgJob(orgId, draft.id)).toMatchObject({ questionId: copy.id });
	});

	it.each([
		["a draft", draftAsking],
		["a published job", publishedAsking],
	])("copies a company's question %s also uses, which keeps it unchanged", async (_, asking) => {
		const orgId = newOrgId();
		const ours = await ourQuestion();
		const copy = await companyCopy({ orgId, jobId: (await draftAsking(orgId, ours.id)).id });
		const other = await asking(orgId, copy.id);
		const draft = await draftAsking(orgId, copy.id);

		const fork = await edit({ orgId, jobId: draft.id }, { statement: "Forked" });

		expect(fork).toMatchObject({ basedOn: ours.id, title: "Ours now", statement: "Forked" });
		expect(fork?.id).not.toBe(copy.id);
		expect(await jobs.readOrgJob(orgId, draft.id)).toMatchObject({ questionId: fork?.id });
		expect(await jobs.readOrgJob(orgId, other.id)).toMatchObject({ questionId: copy.id });
		expect(await questions.get(orgId, copy.id)).toMatchObject({ statement: ours.statement });
	});

	it("copies nothing when it changes nothing", async () => {
		const orgId = newOrgId();
		const ours = await ourQuestion();
		const draft = await draftAsking(orgId, ours.id);

		expect(await edit({ orgId, jobId: draft.id }, {})).toEqual(ours);
	});

	it("is rejected out of bounds, before anything is written", async () => {
		const orgId = newOrgId();
		const scope = { orgId, jobId: (await draftAsking(orgId, (await ourQuestion()).id)).id };
		const rejected = [
			{ title: "  " },
			{ title: "x".repeat(MAX_QUESTION_TITLE_LENGTH + 1) },
			{ statement: "x".repeat(MAX_STATEMENT_LENGTH + 1) },
		];

		for (const patch of rejected) await expect(edit(scope, patch)).rejects.toThrow(ZodError);
	});

	it("gives up, returning null, when the draft's question keeps changing under it", async () => {
		const orgId = newOrgId();
		const [first, second] = await Promise.all([ourQuestion(), ourQuestion()]);
		const draft = await draftAsking(orgId, first.id);
		const actual = await vi.importActual<typeof import("@/db")>("@/db");
		const repointTo = (questionId: QuestionId) => async (queries: Parameters<typeof batch>[0]) => {
			await jobs.update(orgId, draft.id, { questionId });
			return actual.batch(queries);
		};
		vi.mocked(batch).mockImplementationOnce(repointTo(second.id));
		vi.mocked(batch).mockImplementationOnce(repointTo(first.id));

		expect(await edit({ orgId, jobId: draft.id }, { title: "Lost" })).toBeNull();
		expect(await jobs.readOrgJob(orgId, draft.id)).toMatchObject({ questionId: first.id });
	});

	it("returns null for a published job, another organization's, and one with no question", async () => {
		const orgId = newOrgId();
		const { id } = await ourQuestion();
		const open = await publishedAsking(orgId, id);
		const other = await draftAsking(newOrgId(), id);
		const bare = await jobs.create(orgId, newUserId());

		for (const jobId of [open.id, other.id, bare.id])
			expect(await edit({ orgId, jobId }, { title: "Nope" })).toBeNull();
	});
});
