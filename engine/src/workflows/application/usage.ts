import { costOf, MODELS, pricesFor, textOnly } from "@xhire/common";
import type { ModelUsage } from "@xhire/db/schemas";

import type { Applicant } from "@/activities/application";
import type { TaskRequest } from "@/analysis/analyzed";
import { newUsageId } from "@/workflows/ids";

/**
 * What a phase spent on models, priced as rows to record (model_usage): each request with its
 * model's provider and list prices, from the price list (@xhire/common, MODELS), as they are
 * now, how it was sent, and what its tokens cost at those prices, sent that way (costOf).
 *
 *   a clef request of 26,050 input tokens, direct → provider cloudflare, input price 0.24,
 *   cost 26,050 × 0.24 / 1,000,000 = 0.006252 USD
 *   a claude-sonnet-5-5 request of 10,000 input and 4,000 output tokens, batch → input price 2,
 *   output price 10, cost (10,000 × 2 + 4,000 × 10) / 1,000,000 × 0.5 = 0.03 USD
 *
 * Each row's id comes from the workflow's own uuid4, which replays the same, so recording again
 * after a retry finds the same rows. `now` is the workflow's clock.
 */
export function usageRows({
	applicant,
	phase,
	requests,
	now,
}: {
	applicant: Applicant;
	phase: ModelUsage["phase"];
	requests: readonly TaskRequest[];
	now: number;
}): ModelUsage[] {
	return requests.map((request) => {
		const { provider } = MODELS[request.model];
		/** Every model a phase asks reads text: its tokens, and no audio or characters. */
		const used = textOnly(request);
		const prices = pricesFor(request.model, { tokens: used, at: now });
		return {
			id: newUsageId(),
			orgId: applicant.orgId,
			jobId: applicant.jobId,
			applicationId: applicant.applicationId,
			sessionId: null,
			phase,
			task: request.task,
			provider,
			model: request.model,
			mode: request.mode,
			inputTokens: used.inputTokens,
			outputTokens: used.outputTokens,
			cacheWriteTokens: used.cacheWriteTokens,
			cacheReadTokens: used.cacheReadTokens,
			audioMs: used.audioMs,
			characters: used.characters,
			inputPrice: prices.input,
			outputPrice: prices.output,
			cacheWritePrice: prices.cacheWrite,
			cacheReadPrice: prices.cacheRead,
			audioPrice: prices.audio,
			characterPrice: prices.characters,
			costUsd: costOf(used, prices, request.mode),
			prompt: request.prompt,
			createdAt: now,
		};
	});
}
