import { uuid4 } from "@temporalio/workflow";
import { costOf, MODELS } from "@xhire/common";
import type { ModelUsage } from "@xhire/db/schemas";

import type { Applicant } from "@/activities/application";
import type { Spent } from "@/screening/screened";

/**
 * What a phase spent on models, priced as rows to record (model_usage): each request with its
 * model's provider and prices, from the price list (@xhire/common, MODELS), as they are now,
 * and what its tokens cost at them.
 *
 *   a clef request of 26,050 input tokens → provider cloudflare, input price 0.24,
 *   cost 26,050 × 0.24 / 1,000,000 = 0.006252 USD
 *
 * Each row's id comes from the workflow's own uuid4, which replays the same, so recording again
 * after a retry finds the same rows. `now` is the workflow's clock.
 */
export function usageRows({
	applicant,
	phase,
	spent,
	now,
}: {
	applicant: Applicant;
	phase: ModelUsage["phase"];
	spent: readonly Spent[];
	now: number;
}): ModelUsage[] {
	return spent.map((request) => {
		const { provider, prices } = MODELS[request.model];
		return {
			id: uuid4(),
			orgId: applicant.orgId,
			jobId: applicant.jobId,
			applicationId: applicant.applicationId,
			phase,
			task: request.task,
			provider,
			model: request.model,
			inputTokens: request.inputTokens,
			outputTokens: request.outputTokens,
			cacheWriteTokens: request.cacheWriteTokens,
			cacheReadTokens: request.cacheReadTokens,
			inputPrice: prices.input,
			outputPrice: prices.output,
			cacheWritePrice: prices.cacheWrite,
			cacheReadPrice: prices.cacheRead,
			costUsd: costOf(request, prices),
			prompt: request.prompt,
			createdAt: now,
		};
	});
}
