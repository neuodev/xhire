import type { OrgId } from "@xhire/common";
import type { ExpressionBuilder } from "kysely";
import { z } from "zod";

import { db, rowid, type Tables } from "@/db";
import {
	type Assessment,
	type AssessmentPatch,
	AssessmentSchema,
	type NewAssessment,
} from "@/schemas/assessments";

/** What an organization can see: its own assessments and the shared library. */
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
				orgId: assessment.source === "library" ? null : assessment.orgId,
				source: assessment.source,
				title: assessment.title,
				focus: assessment.focus,
				instructions: assessment.instructions ?? null,
				durationMinutes: assessment.durationMinutes ?? null,
				provider: assessment.source === "external" ? assessment.provider : null,
				providerAssessmentId:
					assessment.source === "external" ? assessment.providerAssessmentId : null,
				createdAt: now,
				updatedAt: now,
			})
			.returningAll()
			.executeTakeFirst();
		return AssessmentSchema.parse(row);
	}

	/** An assessment the organization owns, or one from the library. */
	async get(orgId: OrgId, id: string): Promise<Assessment | null> {
		const row = await db
			.selectFrom("assessments")
			.selectAll()
			.where("id", "=", id)
			.where(visibleTo(orgId))
			.executeTakeFirst();
		return row === undefined ? null : AssessmentSchema.parse(row);
	}

	/** The organization's own assessments and the library, newest first. */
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
	 * Only the organization's own assessments can change; the library is ours. Fields the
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
}
