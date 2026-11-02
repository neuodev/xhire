import type { Message, MessageParam } from "@anthropic-ai/sdk/resources/messages";
import type { FailedCheck, Tokens } from "@xhire/common";

import { answerOf, type ClaudeRequest, outputFormat } from "@/clients/anthropic";
import type { FileText } from "@/github/repository";
import { PLAN_MODEL } from "@/interview/plan";
import { revision } from "@/interview/prompt";
import { findBrokenRules, type Plan, PlanSchema } from "@/interview/technical/plan";
import { instructions } from "@/interview/technical/prompt";

/**
 * Asking Sonnet for the assessment review's plan, and reading its answer. A request of its own, not
 * the screening plan's: it answers in another schema, and its answer is reviewed against the files
 * it read.
 */

/**
 * Room for the plan and the thinking before it, in tokens: more questions than the screening's, each
 * with its lines and truth. 20,000 stays under what the SDK sends without streaming.
 */
const PLAN_MAX_TOKENS = 20_000;

/**
 * How hard Sonnet thinks before answering: as for the screening plan, the ARQ schema already walks it
 * through the reasoning, so medium is enough.
 */
const PLAN_EFFORT = "medium";

/** The format Sonnet answers in, which is also what is kept next to the text it reads. */
export const PLAN_FORMAT = outputFormat(PlanSchema);

/**
 * What Sonnet is asked again with, when its plan broke a rule: that plan, and the rules it broke with
 * the reason for each (`findBrokenRules`). Null on the first attempt.
 */
export type Feedback = { plan: Plan; failed: FailedCheck[] } | null;

/** Sonnet's answer, read: the plan, the rules it breaks, and the tokens it took. */
export type PlanAnswer = { plan: Plan; failed: FailedCheck[]; tokens: Tokens };

/**
 * The conversation so far: the sources, cached as the bulk of the input, and when asked again, the
 * last plan and its broken rules.
 *
 *   first:  user: <sources>
 *   again:  user: <sources>, assistant: <last plan>, user: <rules>
 */
function buildConversation(message: string, feedback: Feedback): MessageParam[] {
	const sources: MessageParam = {
		role: "user",
		content: [{ type: "text", text: message, cache_control: { type: "ephemeral" } }],
	};
	if (feedback === null) return [sources];
	return [
		sources,
		{ role: "assistant", content: JSON.stringify(feedback.plan) },
		{ role: "user", content: revision.render({ failed: feedback.failed }) },
	];
}

/** The request for the plan: the cached instructions, the conversation, and the plan's schema. */
export function buildPlanRequest(message: string, feedback: Feedback): ClaudeRequest {
	return {
		model: PLAN_MODEL,
		max_tokens: PLAN_MAX_TOKENS,
		system: [{ type: "text", text: instructions.render(), cache_control: { type: "ephemeral" } }],
		messages: buildConversation(message, feedback),
		output_config: { effort: PLAN_EFFORT, format: PLAN_FORMAT },
	};
}

/** The plan in Sonnet's answer, the rules it breaks against the files it read, and its tokens. */
export function readPlanAnswer(message: Message, files: readonly FileText[]): PlanAnswer {
	const { answer: plan, tokens } = answerOf(message, PlanSchema);
	return { plan, failed: findBrokenRules(plan, files), tokens };
}
