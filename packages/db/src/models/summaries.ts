import { type ApplicationId, ApplicationIdSchema } from "@xhire/common";

import { db } from "@/db";
import { type Summary, SummarySchema } from "@/schemas/summaries";

/** What each stage found, in words, for the recruiter: one row per application and subject. */
export class Summaries {
	/** Saves a summary, replacing the subject's earlier one: writing again never duplicates. */
	async save(summary: Summary): Promise<void> {
		const row = SummarySchema.encode(summary);
		await db
			.insertInto("summaries")
			.values(row)
			.onConflict((conflict) =>
				conflict.columns(["applicationId", "subject"]).doUpdateSet({
					version: row.version,
					textByLocale: row.textByLocale,
					createdAt: row.createdAt,
				}),
			)
			.execute();
	}

	/**
	 * The application's summaries: a row per subject written, so one not written yet is not there.
	 *   the CV and the screening interview written → [{ subject: "cv", … }, { subject: "screening", … }]
	 */
	async ofApplication(applicationId: ApplicationId): Promise<Summary[]> {
		const rows = await db
			.selectFrom("summaries")
			.selectAll()
			.where("applicationId", "=", ApplicationIdSchema.parse(applicationId))
			.execute();
		return rows.map((row) => SummarySchema.parse(row));
	}
}
