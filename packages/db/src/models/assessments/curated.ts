/**
 * Our own assessments (no organization's), managed in /admin. Each is a draft until published,
 * and only published ones reach recruiters (see listedTo). A job keeps one that goes back to a
 * draft, and a published job has its own copy (see Jobs.publish), so edits never reach it.
 */

import { type Expression, type SqlBool, sql } from "kysely";
import { z } from "zod";

import { batch, db, expr, hasWords, rowid } from "@/db";
import {
	CURATED_REQUIREMENTS,
	type CuratedFilters,
	type CuratedList,
	type CuratedPatch,
	CuratedPatchSchema,
	type CuratedPublishResult,
	type CuratedRequirement,
	type CuratedRow,
	CuratedRowSchema,
	type CuratedStatus,
	CuratedSummarySchema,
	type CuratedUsage,
	type NewCuratedAssessment,
} from "@/schemas/assessments";

/** The jobs one of ours reaches, as usage() counts them. */
const UsageSchema = z.strictObject({ drafts: z.number(), published: z.number() });

/** An assessment of ours: one of no organization. */
const OURS = expr("assessments.orgId", "is", null);

/** A new draft of ours: a patch, empty where it sets nothing. */
const NewDraftSchema = CuratedPatchSchema.extend({
	title: CuratedPatchSchema.shape.title.default(""),
	focus: CuratedPatchSchema.shape.focus.default(""),
	tags: CuratedPatchSchema.shape.tags.default([]),
	rubric: CuratedPatchSchema.shape.rubric.default([]),
});

/** Ours matching every word of the query in the title, focus or tags, and the category and level. */
function matching({ query, category, difficulty }: CuratedFilters): Expression<SqlBool> {
	return expr.and([
		OURS,
		hasWords(sql<string>`lower(title || ' ' || focus || ' ' || tags)`, query),
		...(category === null ? [] : [expr("assessments.category", "=", category)]),
		...(difficulty === null ? [] : [expr("assessments.difficulty", "=", difficulty)]),
	]);
}

/**
 * Whether the assessment lacks a requirement for publishing.
 *   title "" → true;  rubric [] → true;  quality null → true;  quality 4 → false
 */
function lacks(assessment: CuratedRow, requirement: CuratedRequirement): boolean {
	const value = assessment[requirement];
	if (Array.isArray(value) || typeof value === "string") return value.length === 0;
	return value === null;
}

/** A patch as columns, its lists as the JSON text the table stores. */
function columnsOf<Patch extends CuratedPatch>({ tags, rubric, ...fields }: Patch) {
	return {
		...fields,
		tags: tags === undefined ? undefined : JSON.stringify(tags),
		rubric: rubric === undefined ? undefined : JSON.stringify(rubric),
	};
}

/** A row read as one of ours; null for none. */
function curatedOrNull(row: unknown): CuratedRow | null {
	return row === undefined ? null : CuratedRowSchema.parse(row);
}

export class Curated {
	/** One of ours; null for none, or a company's. */
	async get(id: string): Promise<CuratedRow | null> {
		const row = await db
			.selectFrom("assessments")
			.selectAll()
			.where("id", "=", id)
			.where(OURS)
			.executeTakeFirst();
		return curatedOrNull(row);
	}

	/**
	 * Ours matching the filters, last changed first, and each status's count under the other
	 * filters, so the counts stay put whichever status is picked.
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

	/** The drafts using one of ours, and the published jobs using it or a copy of it. */
	async usage(id: string): Promise<CuratedUsage> {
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

	/** A new draft of ours with the patch's fields, and no folder or files. */
	async create(patch: CuratedPatch): Promise<CuratedRow> {
		const now = Date.now();
		const row = await db
			.insertInto("assessments")
			.values({
				...columnsOf(NewDraftSchema.parse(patch)),
				id: crypto.randomUUID(),
				status: "draft",
				dataFiles: JSON.stringify([]),
				createdAt: now,
				updatedAt: now,
			})
			.returningAll()
			.executeTakeFirst();
		return CuratedRowSchema.parse(row);
	}

	/**
	 * Edits one of ours; a published one's edit reaches recruiters at once. Null for none, or for
	 * an edit that would leave a published one with nothing to grade.
	 */
	async update(id: string, patch: CuratedPatch): Promise<CuratedRow | null> {
		const parsed = CuratedPatchSchema.parse(patch);
		if (Object.keys(parsed).length === 0) return this.get(id);
		const row = await db
			.updateTable("assessments")
			.set({ ...columnsOf(parsed), updatedAt: Date.now() })
			.where("id", "=", id)
			.where(OURS)
			.$if(parsed.rubric?.length === 0, (query) => query.where("status", "=", "draft"))
			.returningAll()
			.executeTakeFirst();
		return curatedOrNull(row);
	}

	/**
	 * Publishes a draft of ours, or says what it lacks, in the editor's order. Null for none, or
	 * when a concurrent call published it first.
	 *   no time or quality → { published: false, missing: ["durationMinutes", "quality"] }
	 */
	async publish(id: string): Promise<CuratedPublishResult | null> {
		const assessment = await this.get(id);
		if (assessment === null) return null;
		if (assessment.status === "published") return { published: true, assessment };

		const missing = CURATED_REQUIREMENTS.filter((requirement) => lacks(assessment, requirement));
		if (missing.length > 0) return { published: false, missing };

		// The table's CHECK refuses one an edit emptied since the read.
		const published = await this.move(id, "published");
		if (published === null) return null;
		return { published: true, assessment: published };
	}

	/** Takes one of ours back to a draft; jobs using it keep it. Null for no published one. */
	unpublish(id: string): Promise<CuratedRow | null> {
		return this.move(id, "draft");
	}

	/** Deletes a draft of ours that no job uses and no company copied. False when it can't. */
	async remove(id: string): Promise<boolean> {
		const removed = await db
			.deleteFrom("assessments")
			.where("id", "=", id)
			.where(OURS)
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
		const now = Date.now();
		const results = await batch(
			assessments.map(({ levels, tags, rubric, dataFiles, ...assessment }) =>
				db
					.insertInto("assessments")
					.values({
						...assessment,
						status: "published",
						tags: JSON.stringify(tags),
						rubric: JSON.stringify(rubric),
						dataFiles: JSON.stringify(dataFiles),
						createdAt: now,
						updatedAt: now,
					})
					.onConflict((conflict) => conflict.column("id").doNothing()),
			),
		);
		return results.reduce((added, { changes }) => added + changes, 0);
	}

	/** Moves one of ours to `status` from the other; null when it is not there to move. */
	private async move(id: string, status: CuratedStatus): Promise<CuratedRow | null> {
		const row = await db
			.updateTable("assessments")
			.set({ status, updatedAt: Date.now() })
			.where("id", "=", id)
			.where(OURS)
			.where("status", "<>", status)
			.returningAll()
			.executeTakeFirst();
		return curatedOrNull(row);
	}
}
