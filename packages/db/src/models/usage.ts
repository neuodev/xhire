/** What requests to models cost (model_usage): recorded once each, and read back by application. */
import { type ApplicationId, ApplicationIdSchema } from "@xhire/common";

import { batch, chunked, db } from "@/db";
import { type ModelUsage, ModelUsageSchema } from "@/schemas/usage";

/** What requests to models cost (model_usage): written once each, never changed. */
export class Usage {
	/**
	 * Records requests to models, each checked against the schema first, all of them or none. A
	 * request recorded already (by its id) is left as it was, so recording again, as a retry does,
	 * never counts a cost twice. However many there are, each statement binds what D1 allows:
	 *   an analysis's 9 requests × 26 columns → 3 inserts of 3 rows, 78 parameters each, in one batch
	 */
	async record(requests: readonly ModelUsage[]): Promise<void> {
		if (requests.length === 0) return;
		const rows = requests.map((request) => ModelUsageSchema.parse(request));
		await batch(
			chunked(rows, (chunk) =>
				db
					.insertInto("modelUsage")
					.values(chunk)
					.onConflict((conflict) => conflict.column("id").doNothing()),
			),
		);
	}

	/** The requests spent on an application, the oldest first. */
	async ofApplication(applicationId: ApplicationId): Promise<ModelUsage[]> {
		const rows = await db
			.selectFrom("modelUsage")
			.selectAll()
			.where("applicationId", "=", ApplicationIdSchema.parse(applicationId))
			.orderBy("createdAt")
			.orderBy("id")
			.execute();
		return rows.map((row) => ModelUsageSchema.parse(row));
	}
}
