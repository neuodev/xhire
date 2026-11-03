import { type ApplicationId, ApplicationIdSchema } from "@xhire/common";

import { db } from "@/db";
import { type ModelUsage, ModelUsageSchema } from "@/schemas/usage";

/** What requests to models cost (model_usage): written once each, never changed. */
export class Usage {
	/**
	 * Records requests to models, each checked against the schema first. A request recorded
	 * already (by its id) is left as it was, so recording again, as a retry does, never counts a
	 * cost twice.
	 */
	async record(requests: readonly ModelUsage[]): Promise<void> {
		if (requests.length === 0) return;
		const rows = requests.map((request) => ModelUsageSchema.parse(request));
		await db
			.insertInto("modelUsage")
			.values(rows)
			.onConflict((conflict) => conflict.column("id").doNothing())
			.execute();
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
