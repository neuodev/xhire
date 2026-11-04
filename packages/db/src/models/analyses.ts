import { type ApplicationId, ApplicationIdSchema } from "@xhire/common";

import { db } from "@/db";
import { type Analysis, AnalysisSchema } from "@/schemas/analyses";

/** What candidate analysis found about an application: one row per source it read. */
export class Analyses {
	/**
	 * Saves what analysing one source of an application found, replacing an earlier run of the same
	 * source: analysing again (a new version of the algorithm, say) overwrites, never duplicates.
	 */
	async save(analysis: Analysis): Promise<void> {
		/** The row as D1 keeps it, its report as JSON text. */
		const parsed = AnalysisSchema.parse(analysis);
		const row = { ...parsed, report: JSON.stringify(parsed.report) };

		await db
			.insertInto("analyses")
			.values(row)
			.onConflict((conflict) =>
				conflict.columns(["applicationId", "source"]).doUpdateSet({
					version: row.version,
					report: row.report,
					createdAt: row.createdAt,
				}),
			)
			.execute();
	}

	/**
	 * What analysis found about the application, in one query: a row per source it read, so none before
	 * it ran, and a source it has not reached is simply not there.
	 *
	 *   the CV and LinkedIn read, GitHub not yet → [{ source: "cv", … }, { source: "linkedin", … }]
	 */
	async ofApplication(applicationId: ApplicationId): Promise<Analysis[]> {
		const rows = await db
			.selectFrom("analyses")
			.selectAll()
			.where("applicationId", "=", ApplicationIdSchema.parse(applicationId))
			.execute();
		return rows.map((row) => AnalysisSchema.parse({ ...row, report: JSON.parse(row.report) }));
	}
}
