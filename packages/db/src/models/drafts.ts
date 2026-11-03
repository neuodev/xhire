/**
 * What a draft links, its assessment and its question, as their edits guard it: a recruiter edits
 * either through the draft, and an edit never reaches another job (models/assessments/edits.ts,
 * models/questions/edits.ts).
 */

import type { AssessmentId, JobId, OrgId, QuestionId, UserId } from "@xhire/common";
import type { Compilable } from "kysely";

import { batch, db } from "@/db";

/** An organization's job, by id. */
export type JobScope = { orgId: OrgId; jobId: JobId };

/** An edit to what an organization's draft links, made by one of its recruiters. */
export type DraftEdit<Patch> = JobScope & { createdBy: UserId; patch: Patch };

/** A row a draft links: an assessment or a question. */
type LinkedId = AssessmentId | QuestionId;

/** An edit's batch: the row it edits, its statements, and the one whose change says it did. */
export type EditBatch<Id extends LinkedId = LinkedId> = {
	target: Id;
	queries: Compilable[];
	update: Compilable;
};

/** The column a job links a row by: its assessment's, or its question's. */
type Link = "assessmentId" | "questionId";

/** How many times an edit runs before giving up on a draft that keeps changing under it. */
const EDIT_ATTEMPTS = 2;

/** The organization's draft with this id, while it links this row. */
export function draftUsing({ orgId, jobId }: JobScope, link: Link, id: LinkedId) {
	return db
		.selectFrom("jobs")
		.select("id")
		.where("id", "=", jobId)
		.where("orgId", "=", orgId)
		.where("status", "=", "draft")
		.where(link, "=", id);
}

/** The jobs other than the draft linking this row, drafts and published alike. */
export function othersUsing({ jobId }: JobScope, link: Link, id: LinkedId) {
	return db.selectFrom("jobs").select("id").where(link, "=", id).where("id", "<>", jobId);
}

/**
 * Edits the row a draft links: reads it (`source`), runs the batch made over it, and reads back
 * the row edited (`get`). When the draft or its row changed between the read and the write, it
 * runs again against what it then finds. The source as it is when the patch is empty; null for no
 * source, or a draft that kept changing.
 */
export async function editDraft<Row, Id extends LinkedId>({
	empty,
	source,
	batchOver,
	get,
}: {
	empty: boolean;
	source(): Promise<Row | null>;
	batchOver(row: Row): Promise<EditBatch<Id>>;
	get(id: Id): Promise<Row | null>;
}): Promise<Row | null> {
	for (let attempt = 0; attempt < EDIT_ATTEMPTS; attempt++) {
		const row = await source();
		if (row === null || empty) return row;

		const { target, queries, update } = await batchOver(row);
		const results = await batch(queries);
		if (results.at(queries.indexOf(update))?.changes === 1) return get(target);
	}
	return null;
}
