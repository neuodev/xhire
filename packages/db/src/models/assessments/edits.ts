/**
 * The batch an edit to a draft's assessment runs. A recruiter never changes a curated one (only
 * our admins do), nor one another job uses, so jobs never share an edit: such an edit first copies
 * it into a custom one, the company's own, made by the recruiter, and points the draft at the
 * copy. A custom one only this draft uses changes in place. Every statement is guarded, so an
 * edit racing another job's change writes nothing.
 */

import type { OrgId, UserId } from "@xhire/common";
import type { Compilable, Expression, SqlBool } from "kysely";

import { db, expr } from "@/db";
import type { Assessment, AssessmentPatch } from "@/schemas/assessments";

/** An organization's job, by id. */
export type JobScope = { orgId: OrgId; jobId: string };

/** An edit to the assessment of an organization's draft, made by one of its recruiters. */
export type Edit = JobScope & { createdBy: UserId; patch: AssessmentPatch };

/** The batch, the assessment it edits, and the statement whose change says it did. */
type EditBatch = { target: string; queries: Compilable[]; update: Compilable };

/** What a copy takes from its source. */
const CONTENT = [
	"title",
	"focus",
	"instructions",
	"durationMinutes",
	"category",
	"difficulty",
	"tags",
	"rubric",
] as const;

/** The organization's draft with this id, while it uses this assessment. */
function draftUsing({ orgId, jobId }: JobScope, assessmentId: string) {
	return db
		.selectFrom("jobs")
		.select("id")
		.where("id", "=", jobId)
		.where("orgId", "=", orgId)
		.where("status", "=", "draft")
		.where("assessmentId", "=", assessmentId);
}

/** The jobs other than the draft using this assessment, drafts and published alike. */
function othersUsing({ jobId }: JobScope, assessmentId: string) {
	return db
		.selectFrom("jobs")
		.select("id")
		.where("assessmentId", "=", assessmentId)
		.where("id", "<>", jobId);
}

/**
 * Whether the draft may change this assessment in place: the draft uses it, it is the
 * organization's own, and no other job uses it.
 */
function editable(scope: JobScope, assessmentId: string): Expression<SqlBool> {
	return expr.and([
		expr.exists(draftUsing(scope, assessmentId)),
		expr.exists(
			db
				.selectFrom("assessments")
				.select("id")
				.where("id", "=", assessmentId)
				.where("orgId", "=", scope.orgId),
		),
		expr.not(expr.exists(othersUsing(scope, assessmentId))),
	]);
}

/**
 * Copies `source` into a new custom assessment of the organization's with this id, based on the
 * curated one `basedOn`. Writes nothing once the draft no longer uses the source. Used by edits
 * and by Jobs.publish.
 */
export function copyAssessment({
	scope,
	createdBy,
	source,
	basedOn,
	id,
	now,
}: {
	scope: JobScope;
	createdBy: UserId;
	source: string;
	basedOn: string | null;
	id: string;
	now: number;
}): Compilable {
	return db
		.insertInto("assessments")
		.columns(["id", "kind", "orgId", "createdBy", "basedOn", ...CONTENT, "createdAt", "updatedAt"])
		.expression(
			db
				.selectFrom("assessments")
				.select((eb) => [
					eb.val(id).as("id"),
					eb.val("custom").as("kind"),
					eb.val(scope.orgId).as("orgId"),
					eb.val(createdBy).as("createdBy"),
					eb.val(basedOn).as("basedOn"),
					...CONTENT,
					eb.val(now).as("createdAt"),
					eb.val(now).as("updatedAt"),
				])
				.where("id", "=", source)
				.where(expr.exists(draftUsing(scope, source))),
		);
}

/**
 * The statements copying the draft's assessment into a new custom one with this id, based on the
 * curated one the source is or was copied from, and pointing the draft at it. Nothing is written
 * when the draft no longer uses the source.
 */
function copyOf({
	edit,
	source,
	id,
	now,
}: {
	edit: Edit;
	source: Assessment;
	id: string;
	now: number;
}): Compilable[] {
	const basedOn = source.kind === "curated" ? source.id : source.basedOn;
	const stillUsed = expr.exists(draftUsing(edit, source.id));
	const copy = copyAssessment({
		scope: edit,
		createdBy: edit.createdBy,
		source: source.id,
		basedOn,
		id,
		now,
	});
	const repoint = db
		.updateTable("jobs")
		.set({ assessmentId: id, updatedAt: now })
		.where("id", "=", edit.jobId)
		.where(stillUsed)
		.where(expr.exists(db.selectFrom("assessments").select("id").where("id", "=", id)));
	return [copy, repoint];
}

/**
 * The batch writing the patch over the draft's assessment, `source`: over a copy when it is
 * curated or another job uses it, otherwise in place.
 */
export async function editBatch({
	edit,
	patch: { rubric, ...fields },
	source,
}: {
	edit: Edit;
	patch: AssessmentPatch;
	source: Assessment;
}): Promise<EditBatch> {
	const shared = (await othersUsing(edit, source.id).executeTakeFirst()) !== undefined;
	const copy = source.kind === "curated" || shared;
	const target = copy ? crypto.randomUUID() : source.id;
	const now = Date.now();
	const update = db
		.updateTable("assessments")
		.set({
			...fields,
			rubric: rubric === undefined ? undefined : JSON.stringify(rubric),
			updatedAt: now,
		})
		.where("id", "=", target)
		.where(editable(edit, target));
	const queries = [...(copy ? copyOf({ edit, source, id: target, now }) : []), update];
	return { target, queries, update };
}
