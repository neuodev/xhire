import type { Message } from "@anthropic-ai/sdk/resources/messages";

import { answerOf, type ClaudeRequest, outputFormat } from "@/clients/anthropic";
import type { FileText } from "@/github/repository";
import { PLAN_MODEL, revision } from "@/interview/shared";
import {
	type Feedback,
	findBrokenRules,
	PlanSchema,
	type ReviewedPlan,
} from "@/interview/technical/plan";
import { instructions } from "@/interview/technical/prompt";
import { buildConversation } from "@/shared/attempts";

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
 * The request for the plan: the cached instructions, the conversation (shared/attempts.ts), and the
 * plan's schema.
 */
export function buildPlanRequest(message: string, feedback: Feedback): ClaudeRequest {
	return {
		model: PLAN_MODEL,
		max_tokens: PLAN_MAX_TOKENS,
		system: [{ type: "text", text: instructions.render(), cache_control: { type: "ephemeral" } }],
		messages: buildConversation({ message, feedback, revision }),
		output_config: { effort: PLAN_EFFORT, format: PLAN_FORMAT },
	};
}

/** The plan in Sonnet's answer, the rules it breaks against the files it read, and its tokens. */
export function readPlanAnswer(message: Message, files: readonly FileText[]): ReviewedPlan {
	const answered = answerOf(message, PlanSchema);
	return { ...answered, failed: findBrokenRules(answered.answer, files) };
}
