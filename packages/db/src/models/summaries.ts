import { type ApplicationId, ApplicationIdSchema } from "@xhire/common";

import { db } from "@/db";
import { type Summary, SummarySchema } from "@/schemas/summaries";

/** What each stage found, written for the recruiter: one row per application and subject. */
export class Summaries {
	/**
	 * Saves a summary, replacing the subject's earlier one: writing again (a retry, or a new version
	 * of the prompt) overwrites, never duplicates.
	 */
	async save(summary: Summary): Promise<void> {
		const row = SummarySchema.parse(summary);
		await db
			.insertInto("summaries")
			.values(row)
			.onConflict((conflict) =>
				conflict.columns(["applicationId", "subject"]).doUpdateSet({
					version: row.version,
					text: row.text,
					createdAt: row.createdAt,
				}),
			)
			.execute();
	}

	/**
	 * The application's summaries, in one query: a row per subject written, so a subject not reached
	 * yet is simply not there.
	 *
	 *   the CV and the screening interview summarised → [{ subject: "cv", … }, { subject: "screening", … }]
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
