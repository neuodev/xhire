/**
 * What evaluating candidates' submissions found, one per application:
 * models.assessments.evaluations.
 */

import { type ApplicationId, ApplicationIdSchema } from "@xhire/common";

import { db } from "@/db";
import { type AssessmentEvaluation, AssessmentEvaluationSchema } from "@/schemas/assessments";

/** What evaluating candidates' submissions found, written by the application workflow. */
export class Evaluations {
	/**
	 * Saves what evaluating the application's submission found, replacing an earlier evaluation:
	 * evaluating again, as a retry or a new version does, overwrites, never duplicates.
	 */
	async save(evaluation: AssessmentEvaluation): Promise<void> {
		const { report, ...rest } = AssessmentEvaluationSchema.parse(evaluation);
		const row = { ...rest, report: JSON.stringify(report) };
		await db
			.insertInto("assessmentEvaluations")
			.values(row)
			.onConflict((conflict) =>
				conflict.column("applicationId").doUpdateSet({
					version: row.version,
					report: row.report,
					createdAt: row.createdAt,
				}),
			)
			.execute();
	}

	/** What evaluating the application's submission found; null before it ran. */
	async readEvaluation(applicationId: ApplicationId): Promise<AssessmentEvaluation | null> {
		const row = await db
			.selectFrom("assessmentEvaluations")
			.selectAll()
			.where("applicationId", "=", ApplicationIdSchema.parse(applicationId))
			.executeTakeFirst();
		if (row === undefined) return null;
		return AssessmentEvaluationSchema.parse({ ...row, report: JSON.parse(row.report) });
	}
}
