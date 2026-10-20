import { z } from "zod";

import { batch, db } from "@/db";

/**
 * Development's destructive tools, kept apart from the models the product runs on, so nothing
 * else reaches them by mistake. Each takes something back to an earlier moment, deleting what
 * happened since; its caller checks first that it runs in development (web/src/server/inspect.ts),
 * and does what D1 does not hold itself (the bucket's files, the workflow's run).
 */
export class Dev {
	/**
	 * Takes an application back to the moment the candidate applied: every row the application
	 * workflow wrote for it is deleted, in one atomic batch, so a fresh run can do it all again
	 * from its first event. The application stays, and so do the candidate and their CV.
	 *
	 *   linkedin_profiles   what screening scraped (its lists go with it)
	 *   screenings          the three reports
	 *   interviews          the invitation (its sections, questions and notes go with it)
	 *   model_usage         what its requests to models cost
	 *   transactions        its charges, settled, pending or cancelled: the credit they took is
	 *                       the organisation's again
	 */
	async rewindApplication(applicationId: string): Promise<void> {
		const id = z.uuid().parse(applicationId);
		await batch([
			db.deleteFrom("linkedinProfiles").where("applicationId", "=", id),
			db.deleteFrom("screenings").where("applicationId", "=", id),
			db.deleteFrom("interviews").where("applicationId", "=", id),
			db.deleteFrom("modelUsage").where("applicationId", "=", id),
			db.deleteFrom("transactions").where("applicationId", "=", id),
		]);
	}
}
