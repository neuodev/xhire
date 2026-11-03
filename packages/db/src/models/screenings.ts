import { type ApplicationId, ApplicationIdSchema } from "@xhire/common";

import { db } from "@/db";
import { type Screening, ScreeningSchema } from "@/schemas/screenings";

export class Screenings {
	/**
	 * Saves what screening one source of an application found, replacing an earlier run of the
	 * same source: screening again (a new version of the algorithm, say) overwrites, never
	 * duplicates.
	 */
	async save(screening: Screening): Promise<void> {
		const { report, ...rest } = ScreeningSchema.parse(screening);
		const row = { ...rest, report: JSON.stringify(report) };
		await db
			.insertInto("screenings")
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

	/** What screening the source of the application found; null before it ran. */
	async get(applicationId: ApplicationId, source: Screening["source"]): Promise<Screening | null> {
		const row = await db
			.selectFrom("screenings")
			.selectAll()
			.where("applicationId", "=", ApplicationIdSchema.parse(applicationId))
			.where("source", "=", source)
			.executeTakeFirst();
		if (row === undefined) return null;
		return ScreeningSchema.parse({ ...row, report: JSON.parse(row.report) });
	}
}
