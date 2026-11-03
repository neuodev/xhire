/**
 * The batch an edit to a draft's question runs, as models/assessments/edits.ts runs one to its
 * assessment: one of ours, or a copy another job uses, is first copied into the company's own,
 * made by the recruiter, and the draft points at the copy; a copy only this draft uses changes in
 * place. Every statement is guarded, so an edit racing another job's change writes nothing.
 */

import { newQuestionId, type QuestionId, type UserId } from "@xhire/common";
import type { Compilable, Expression, SqlBool } from "kysely";

import { db, expr } from "@/db";
import {
	type DraftEdit,
	draftUsing,
	type EditBatch,
	type JobScope,
	othersUsing,
} from "@/models/drafts";
import type { Question, QuestionPatch } from "@/schemas/questions";

/** An edit to the question of an organization's draft, made by one of its recruiters. */
export type QuestionEdit = DraftEdit<QuestionPatch>;

/** What a copy takes from its source. */
const CONTENT = ["title", "difficulty", "tags", "statement", "solution"] as const;

/**
 * Whether the draft may change this question in place: the draft uses it, it is the
 * organization's own, and no other job uses it.
 */
function editable(scope: JobScope, questionId: QuestionId): Expression<SqlBool> {
	return expr.and([
		expr.exists(draftUsing(scope, "questionId", questionId)),
		expr.exists(
			db
				.selectFrom("questions")
				.select("id")
				.where("id", "=", questionId)
				.where("orgId", "=", scope.orgId),
		),
		expr.not(expr.exists(othersUsing(scope, "questionId", questionId))),
	]);
}

/**
 * Copies `source` into a new question of the organization's with this id, based on the one of
 * ours `basedOn`. Writes nothing once the draft no longer uses the source. Used by edits and by
 * Jobs.publish.
 */
export function copyQuestion({
	scope,
	createdBy,
	source,
	basedOn,
	id,
	now,
}: {
	scope: JobScope;
	createdBy: UserId;
	source: QuestionId;
	basedOn: QuestionId;
	id: QuestionId;
	now: number;
}): Compilable {
	return db
		.insertInto("questions")
		.columns(["id", "orgId", "createdBy", "basedOn", ...CONTENT, "createdAt", "updatedAt"])
		.expression(
			db
				.selectFrom("questions")
				.select((eb) => [
					eb.val(id).as("id"),
					eb.val(scope.orgId).as("orgId"),
					eb.val(createdBy).as("createdBy"),
					eb.val(basedOn).as("basedOn"),
					...CONTENT,
					eb.val(now).as("createdAt"),
					eb.val(now).as("updatedAt"),
				])
				.where("id", "=", source)
				.where(expr.exists(draftUsing(scope, "questionId", source))),
		);
}

/**
 * The batch writing the patch over the draft's question, `source`: over a copy when it is one of
 * ours or another job uses it, otherwise in place.
 */
export async function editBatch({
	edit,
	patch,
	source,
}: {
	edit: QuestionEdit;
	patch: QuestionPatch;
	source: Question;
}): Promise<EditBatch<QuestionId>> {
	const shared =
		(await othersUsing(edit, "questionId", source.id).executeTakeFirst()) !== undefined;
	const copy = source.orgId === null || shared;
	const target = copy ? newQuestionId() : source.id;
	const now = Date.now();
	const update = db
		.updateTable("questions")
		.set({ ...patch, updatedAt: now })
		.where("id", "=", target)
		.where(editable(edit, target));
	if (!copy) return { target, queries: [update], update };

	/** The copy, then the draft pointed at it, while it still uses the source. */
	const copied = copyQuestion({
		scope: edit,
		createdBy: edit.createdBy,
		source: source.id,
		basedOn: source.orgId === null ? source.id : source.basedOn,
		id: target,
		now,
	});
	const repoint = db
		.updateTable("jobs")
		.set({ questionId: target, updatedAt: now })
		.where("id", "=", edit.jobId)
		.where(expr.exists(draftUsing(edit, "questionId", source.id)))
		.where(expr.exists(db.selectFrom("questions").select("id").where("id", "=", target)));
	return { target, queries: [copied, repoint, update], update };
}
