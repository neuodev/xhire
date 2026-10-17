import { models } from "@xhire/db/node";
import type { ModelUsage } from "@xhire/db/schemas";

/**
 * Records what requests to models cost (model_usage), priced by the workflow. Each row's id is
 * the workflow's, so a retry records nothing twice.
 */
export async function recordUsage(requests: ModelUsage[]): Promise<void> {
	await models.usage.record(requests);
}
