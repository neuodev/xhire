import { costOf, MODELS, pricesFor, type Tokens, textOnly } from "@xhire/common";
import type { ModelUsage } from "@xhire/db/schemas";
import type { AgentArgs } from "@xhire/workflows";

import { AGENT_MODEL } from "@/agent/model";
import { newUsageId } from "@/workflows/ids";

/**
 * What one of the agent's turns cost, as a row to record (model_usage): the session's, in the
 * agent phase, at the model's list prices now, sent directly.
 *
 *   10,000 input, 600 output, 20,000 cache-read tokens on claude-sonnet-5-5
 *   → (10,000 × 2 + 600 × 10 + 20,000 × 0.2) / 1,000,000 = 0.03 USD
 *
 * Its id comes from the workflow's own uuid4, which replays the same, so recording again after
 * a retry finds the same row. `now` is the workflow's clock.
 */
export function turnUsage({
	args,
	tokens,
	now,
}: {
	args: AgentArgs;
	tokens: Tokens;
	now: number;
}): ModelUsage {
	const { provider } = MODELS[AGENT_MODEL];
	/** The agent reads text: its tokens, and no audio or characters. */
	const used = textOnly(tokens);
	const prices = pricesFor(AGENT_MODEL, { tokens: used, at: now });
	return {
		id: newUsageId(),
		orgId: args.orgId,
		// A turn is the session's, not any one job's, however many jobs it touches.
		jobId: null,
		applicationId: null,
		sessionId: args.sessionId,
		phase: "agent",
		task: "agent-turn",
		provider,
		model: AGENT_MODEL,
		mode: "direct",
		...used,
		inputPrice: prices.input,
		outputPrice: prices.output,
		cacheWritePrice: prices.cacheWrite,
		cacheReadPrice: prices.cacheRead,
		audioPrice: prices.audio,
		characterPrice: prices.characters,
		costUsd: costOf(used, prices, "direct"),
		prompt: null,
		createdAt: now,
	};
}
