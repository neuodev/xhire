import type { OrgId } from "@xhire/common";
import type { ExpressionBuilder } from "kysely";
import { z } from "zod";

import { batch, db, rowid, type Tables } from "@/db";
import {
	type Assessment,
	type AssessmentPatch,
	AssessmentSchema,
	type NewAssessment,
	type NewCuratedAssessment,
} from "@/schemas/assessments";

/** What an organization can see: its own assessments and the curated ones, shared by everyone. */
export function visibleTo(orgId: OrgId) {
	return (eb: ExpressionBuilder<Tables, "assessments">) =>
		eb.or([eb("orgId", "=", orgId), eb("orgId", "is", null)]);
}

export class Assessments {
	async create(assessment: NewAssessment): Promise<Assessment> {
		const now = Date.now();
		const row = await db
			.insertInto("assessments")
			.values({
				id: crypto.randomUUID(),
				orgId: assessment.orgId,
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

	/** The organization's own assessments and the curated ones, newest first. */
	async list(orgId: OrgId): Promise<Assessment[]> {
		const rows = await db
			.selectFrom("assessments")
			.selectAll()
			.where(visibleTo(orgId))
			.orderBy("createdAt", "desc")
			.orderBy(rowid, "desc")
			.execute();
		return z.array(AssessmentSchema).parse(rows);
	}

	/**
	 * Only the organization's own assessments can change; curated ones are shared. Fields the
	 * patch leaves out are kept. Null when the organization owns no assessment with this id.
	 */
	async update(orgId: OrgId, id: string, patch: AssessmentPatch): Promise<Assessment | null> {
		const row = await db
			.updateTable("assessments")
			.set({
				title: patch.title,
				focus: patch.focus,
				instructions: patch.instructions,
				durationMinutes: patch.durationMinutes,
				updatedAt: Date.now(),
			})
			.where("id", "=", id)
			.where("orgId", "=", orgId)
			.returningAll()
			.executeTakeFirst();
		return row === undefined ? null : AssessmentSchema.parse(row);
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
}
