/**
 * The curated assessments, ours, as our admins manage them in /admin: models.assessments.curated.
 * Each is a draft until published, and only published ones reach recruiters (see listedTo). A job
 * keeps one that goes back to a draft, and a published job has its own copy (see Jobs.publish),
 * so edits never reach it.
 */

import { type AssessmentId, newAssessmentId } from "@xhire/common";
import { type Expression, type SqlBool, sql } from "kysely";
import { z } from "zod";

import { batch, db, expr, hasWords, rowid } from "@/db";
import {
	CURATED_REQUIREMENTS,
	type CuratedAssessment,
	CuratedAssessmentSchema,
	type CuratedFilters,
	type CuratedList,
	type CuratedPatch,
	CuratedPatchSchema,
	type CuratedPublishResult,
	type CuratedStatus,
	CuratedSummarySchema,
	type CuratedUsage,
	isUnset,
	type NewCuratedAssessment,
	NewCuratedAssessmentSchema,
} from "@/schemas/assessments";

/** The jobs a curated assessment reaches, as readUsage() counts them. */
const UsageSchema = z.strictObject({ drafts: z.number(), published: z.number() });

/** An assessment of the curated kind. */
const CURATED = expr("assessments.kind", "=", "curated");

/** One with all a published one needs, read as it is written. */
const COMPLETE = sql<SqlBool>`title <> '' AND focus <> '' AND instructions <> ''
	AND json_array_length(rubric) > 0 AND duration_minutes IS NOT NULL AND category IS NOT NULL
	AND difficulty IS NOT NULL AND quality IS NOT NULL`;

/** A new curated draft: a patch, empty where it sets nothing. */
const NewDraftSchema = CuratedPatchSchema.extend({
	title: CuratedPatchSchema.shape.title.default(""),
	focus: CuratedPatchSchema.shape.focus.default(""),
	tags: CuratedPatchSchema.shape.tags.default([]),
	rubric: CuratedPatchSchema.shape.rubric.default([]),
});

/**
 * The curated ones matching every word of the query in the title, focus or tags, and the
 * category and level.
 */
function matching({ query, category, difficulty }: CuratedFilters): Expression<SqlBool> {
	return expr.and([
		CURATED,
		hasWords(sql<string>`lower(title || ' ' || focus || ' ' || tags)`, query),
		...(category === null ? [] : [expr("assessments.category", "=", category)]),
		...(difficulty === null ? [] : [expr("assessments.difficulty", "=", difficulty)]),
	]);
}

/**
 * Whether the patch empties text or checks a published one needs.
 *   { title: "" } → true;  { rubric: [] } → true;  { title: "Rate limiter" } → false
 */
function empties({ title, focus, instructions, rubric }: CuratedPatch): boolean {
	return [title, focus, instructions, rubric].some((value) => value?.length === 0);
}

/** A patch as columns, its lists as the JSON text the table stores. */
function columnsOf({ tags, rubric, ...fields }: CuratedPatch) {
	return {
		...fields,
		tags: tags === undefined ? undefined : JSON.stringify(tags),
		rubric: rubric === undefined ? undefined : JSON.stringify(rubric),
	};
}

/** A row read as a curated assessment; null for none. */
function curatedOrNull(row: unknown): CuratedAssessment | null {
	return row === undefined ? null : CuratedAssessmentSchema.parse(row);
}

/** The curated assessments, held by Assessments. */
export class Curated {
	/** A curated assessment; null for none, or a custom one. */
	async readCurated(id: AssessmentId): Promise<CuratedAssessment | null> {
		const row = await db
			.selectFrom("assessments")
			.selectAll()
			.where("id", "=", id)
			.where(CURATED)
			.executeTakeFirst();
		return curatedOrNull(row);
	}

	/**
	 * The curated ones matching the filters, last changed first, and each status's count under the
	 * other filters, so the counts stay put whichever status is picked.
	 */
	async list(filters: CuratedFilters): Promise<CuratedList> {
		const rows = await db
			.selectFrom("assessments")
			.select(CuratedSummarySchema.keyof().options)
			.where(matching(filters))
			.orderBy("updatedAt", "desc")
			.orderBy(rowid, "desc")
			.execute();
		const all = z.array(CuratedSummarySchema).parse(rows);
		/** Each status's matches: 2 drafts and 279 published → { draft: 2, published: 279 }. */
		const count = (status: CuratedStatus) => all.filter((row) => row.status === status).length;
		return {
			assessments: all.filter(({ status }) => filters.status === null || status === filters.status),
			counts: { draft: count("draft"), published: count("published") },
		};
	}

	/** The drafts using a curated assessment, and the published jobs using it or a copy of it. */
	async readUsage(id: AssessmentId): Promise<CuratedUsage> {
		const copies = db.selectFrom("assessments").select("id").where("basedOn", "=", id);
		const row = await db
			.selectFrom("jobs")
			.select([
				sql<number>`coalesce(sum(status = 'draft' AND assessment_id = ${id}), 0)`.as("drafts"),
				sql<number>`coalesce(sum(status <> 'draft'), 0)`.as("published"),
			])
			.where((eb) => eb.or([eb("assessmentId", "=", id), eb("assessmentId", "in", copies)]))
			.executeTakeFirst();
		return UsageSchema.parse(row);
	}

	/** A new curated draft with the patch's fields, and no folder. */
	async create(patch: CuratedPatch): Promise<CuratedAssessment> {
		const { tags, rubric, ...fields } = NewDraftSchema.parse(patch);
		const now = Date.now();
		const row = await db
			.insertInto("assessments")
			.values({
				...fields,
				id: newAssessmentId(),
				kind: "curated",
				status: "draft",
				tags: JSON.stringify(tags),
				rubric: JSON.stringify(rubric),
				createdAt: now,
				updatedAt: now,
			})
			.returningAll()
			.executeTakeFirst();
		return CuratedAssessmentSchema.parse(row);
	}

	/**
	 * Edits a curated assessment; a published one's edit reaches recruiters at once. Null for none,
	 * or for an edit that would empty a published one's text or checks.
	 */
	async update(id: AssessmentId, patch: CuratedPatch): Promise<CuratedAssessment | null> {
		const parsed = CuratedPatchSchema.parse(patch);
		if (Object.keys(parsed).length === 0) return this.readCurated(id);
		const row = await db
			.updateTable("assessments")
			.set({ ...columnsOf(parsed), updatedAt: Date.now() })
			.where("id", "=", id)
			.where(CURATED)
			.$if(empties(parsed), (query) => query.where("status", "=", "draft"))
			.returningAll()
			.executeTakeFirst();
		return curatedOrNull(row);
	}

	/**
	 * Publishes a curated draft, or says what it lacks, in the editor's order. Null for none, when
	 * a concurrent call published it first, or when an edit emptied it since the read.
	 *   no time or quality → { published: false, missing: ["durationMinutes", "quality"] }
	 */
	async publish(id: AssessmentId): Promise<CuratedPublishResult | null> {
		const assessment = await this.readCurated(id);
		if (assessment === null) return null;
		if (assessment.status === "published") return { published: true, assessment };

		const missing = CURATED_REQUIREMENTS.filter((requirement) => isUnset(assessment[requirement]));
		if (missing.length > 0) return { published: false, missing };

		const published = await this.setStatus(id, "published");
		if (published === null) return null;
		return { published: true, assessment: published };
	}

	/** Takes a curated one back to a draft; jobs using it keep it. Null for no published one. */
	unpublish(id: AssessmentId): Promise<CuratedAssessment | null> {
		return this.setStatus(id, "draft");
	}

	/** Deletes a curated draft that no job uses and no company copied. False when it can't. */
	async remove(id: AssessmentId): Promise<boolean> {
		const removed = await db
			.deleteFrom("assessments")
			.where("id", "=", id)
			.where(CURATED)
			.where("status", "=", "draft")
			.where(({ exists, not, selectFrom }) =>
				not(exists(selectFrom("jobs").select("id").where("assessmentId", "=", id))),
			)
			.where(({ exists, not, selectFrom }) =>
				not(exists(selectFrom("assessments as copies").select("id").where("basedOn", "=", id))),
			)
			.returning("id")
			.executeTakeFirst();
		return removed !== undefined;
	}

	/**
	 * Indexes the take-home library's assessments, published, and returns how many it added. One
	 * already here (by id) is left as it is, keeping our admins' edits; a new one in a folder
	 * another holds fails. One statement per row, as D1 binds at most 100 values each; one batch,
	 * all or none.
	 */
	async add(assessments: readonly NewCuratedAssessment[]): Promise<number> {
		if (assessments.length === 0) return 0;
		const parsed = z.array(NewCuratedAssessmentSchema).parse(assessments);
		const now = Date.now();
		const results = await batch(
			parsed.map(({ levels, tags, rubric, ...assessment }) =>
				db
					.insertInto("assessments")
					.values({
						...assessment,
						kind: "curated",
						status: "published",
						tags: JSON.stringify(tags),
						rubric: JSON.stringify(rubric),
						createdAt: now,
						updatedAt: now,
					})
					.onConflict((conflict) => conflict.column("id").doNothing()),
			),
		);
		return results.reduce((added, { changes }) => added + changes, 0);
	}

	/**
	 * Moves a curated assessment to `status` from the other; null when it is not there to move, or
	 * is not complete enough to publish.
	 */
	private async setStatus(
		id: AssessmentId,
		status: CuratedStatus,
	): Promise<CuratedAssessment | null> {
		const row = await db
			.updateTable("assessments")
			.set({ status, updatedAt: Date.now() })
			.where("id", "=", id)
			.where(CURATED)
			.where("status", "<>", status)
			.$if(status === "published", (query) => query.where(COMPLETE))
			.returningAll()
			.executeTakeFirst();
		return curatedOrNull(row);
	}
}
