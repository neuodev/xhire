import type { OrgId } from "@xhire/common";
import { type Expression, type ExpressionBuilder, type SqlBool, sql } from "kysely";
import { z } from "zod";

import { batch, db, expr, rowid, type Tables } from "@/db";
import { type Edit, editBatch, type JobScope } from "@/models/assessments/edits";
import {
	type Assessment,
	AssessmentPatchSchema,
	AssessmentSchema,
	type AssessmentSummary,
	AssessmentSummarySchema,
	type NewAssessment,
	type NewCuratedAssessment,
	SUMMARY_COLUMNS,
} from "@/schemas/assessments";

/** How many times an edit runs before giving up on a draft that keeps changing under it. */
const EDIT_ATTEMPTS = 2;

/** What an organization can see: its own assessments and the curated ones, shared by everyone. */
export function visibleTo(orgId: OrgId): Expression<SqlBool> {
	return expr.or([expr("assessments.orgId", "=", orgId), expr("assessments.orgId", "is", null)]);
}

export class Assessments {
	/** A company's assessment made from scratch. */
	async create(assessment: NewAssessment): Promise<Assessment> {
		const now = Date.now();
		const row = await db
			.insertInto("assessments")
			.values({
				id: crypto.randomUUID(),
				orgId: assessment.orgId,
				createdBy: assessment.createdBy,
				title: assessment.title,
				focus: assessment.focus,
				instructions: assessment.instructions ?? null,
				durationMinutes: assessment.durationMinutes ?? null,
				createdAt: now,
				updatedAt: now,
			})
			.returningAll()
			.executeTakeFirst();
		return AssessmentSchema.parse(row);
	}

	/** An assessment the organization owns, or a curated one. */
	async get(orgId: OrgId, id: string): Promise<Assessment | null> {
		const row = await db
			.selectFrom("assessments")
			.selectAll()
			.where("id", "=", id)
			.where(visibleTo(orgId))
			.executeTakeFirst();
		return row === undefined ? null : AssessmentSchema.parse(row);
	}

	/** What the organization can choose from: its own, then the curated ones, each newest first. */
	async library(orgId: OrgId): Promise<AssessmentSummary[]> {
		const rows = await db
			.selectFrom("assessments")
			.select(SUMMARY_COLUMNS)
			.where(visibleTo(orgId))
			.orderBy(sql`org_id IS NULL`)
			.orderBy("createdAt", "desc")
			.orderBy(rowid, "desc")
			.execute();
		return z.array(AssessmentSummarySchema).parse(rows);
	}

	/**
	 * Edits the assessment of the organization's draft, as models/assessments/edits.ts describes,
	 * and returns it as it then stands. When the draft or its assessment changed between the read
	 * and the write, the edit runs again against what it then finds. Null when the organization
	 * has no draft with this id using an assessment, or the draft kept changing.
	 */
	async edit(edit: Edit): Promise<Assessment | null> {
		const patch = AssessmentPatchSchema.parse(edit.patch);
		for (let attempt = 0; attempt < EDIT_ATTEMPTS; attempt++) {
			const source = await this.ofDraft(edit);
			if (source === null || Object.keys(patch).length === 0) return source;

			const { target, queries, update } = await editBatch({ edit, patch, source });
			const results = await batch(queries);
			if (results.at(queries.indexOf(update))?.changes === 1) return this.get(edit.orgId, target);
		}
		return null;
	}

	/**
	 * Points the draft back at the curated assessment its company's one was made from, which stays
	 * the company's. Null when the organization has no draft with this id using one of its own
	 * assessments made from one of ours.
	 */
	async restore({ orgId, jobId }: JobScope): Promise<Assessment | null> {
		const basedOn = (eb: ExpressionBuilder<Tables, "jobs">) =>
			eb
				.selectFrom("assessments")
				.select("basedOn")
				.whereRef("assessments.id", "=", "jobs.assessmentId")
				.where("assessments.orgId", "=", orgId);
		const row = await db
			.updateTable("jobs")
			.set((eb) => ({ assessmentId: basedOn(eb), updatedAt: Date.now() }))
			.where("id", "=", jobId)
			.where("orgId", "=", orgId)
			.where("status", "=", "draft")
			.where((eb) => eb(basedOn(eb), "is not", null))
			.returning("assessmentId")
			.executeTakeFirst();
		if (row === undefined || row.assessmentId === null) return null;
		return this.get(orgId, row.assessmentId);
	}

	/**
	 * Indexes the curated assessments. One indexed before, by id, is updated and keeps its
	 * createdAt; an id an organization's assessment holds is left as it is. One batch: all of
	 * them, or none. One statement per row, as D1 binds at most 100 values a statement.
	 */
	async upsertCurated(assessments: readonly NewCuratedAssessment[]): Promise<void> {
		if (assessments.length === 0) return;
		const now = Date.now();
		await batch(
			assessments.map((assessment) =>
				db
					.insertInto("assessments")
					.values({
						...assessment,
						tags: JSON.stringify(assessment.tags),
						levels: JSON.stringify(assessment.levels),
						rubric: JSON.stringify(assessment.rubric),
						dataFiles: JSON.stringify(assessment.dataFiles),
						createdAt: now,
						updatedAt: now,
					})
					.onConflict((conflict) =>
						conflict
							.column("id")
							.doUpdateSet((eb) => ({
								slug: eb.ref("excluded.slug"),
								url: eb.ref("excluded.url"),
								title: eb.ref("excluded.title"),
								focus: eb.ref("excluded.focus"),
								instructions: eb.ref("excluded.instructions"),
								durationMinutes: eb.ref("excluded.durationMinutes"),
								category: eb.ref("excluded.category"),
								difficulty: eb.ref("excluded.difficulty"),
								tags: eb.ref("excluded.tags"),
								levels: eb.ref("excluded.levels"),
								rubric: eb.ref("excluded.rubric"),
								dataFiles: eb.ref("excluded.dataFiles"),
								quality: eb.ref("excluded.quality"),
								updatedAt: eb.ref("excluded.updatedAt"),
							}))
							.where("assessments.orgId", "is", null),
					),
			),
		);
	}

	/** The assessment the organization's draft uses; null for no draft or no assessment. */
	private async ofDraft({ orgId, jobId }: JobScope): Promise<Assessment | null> {
		const row = await db
			.selectFrom("jobs")
			.innerJoin("assessments", "assessments.id", "jobs.assessmentId")
			.selectAll("assessments")
			.where("jobs.id", "=", jobId)
			.where("jobs.orgId", "=", orgId)
			.where("jobs.status", "=", "draft")
			.executeTakeFirst();
		return row === undefined ? null : AssessmentSchema.parse(row);
	}
}
