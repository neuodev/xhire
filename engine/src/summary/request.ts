/** Asking Haiku for a summary, whichever stage's, and reading its answer. */
import type { Message } from "@anthropic-ai/sdk/resources/messages";
import { failedChecks, type Prompt } from "@xhire/common";
import type { z } from "zod";

import { buildOutputFormat, type ClaudeRequest, readAnswer } from "@/clients/anthropic";
import { buildConversation, type CheckedAnswer, type Feedback } from "@/shared/attempts";
import { SUMMARY_MODEL, type SummaryAnswer, summaryRevision } from "@/summary/shared";

/** Room for the answer, some 2,000 tokens in both languages, and the thinking before it. */
const SUMMARY_MAX_TOKENS = 8_000;

/** How hard Haiku thinks before answering: the ARQ schema walks it through, and a summary is short. */
const SUMMARY_EFFORT = "low";

/**
 * The request: the stage's cached instructions, the message, and its schema. Asked again, the
 * conversation goes on from Haiku's last answer, then the rules it broke (`summaryRevision`).
 */
export function buildSummaryRequest({
	instructions,
	schema,
	message,
	feedback,
}: {
	/** The stage's system prompt. */
	instructions: Prompt<Record<never, never>>;
	/** The schema Haiku answers in. */
	schema: z.ZodType<SummaryAnswer>;
	/** What Haiku writes the summary from. */
	message: string;
	/** The last answer and the rules it broke; null the first time. */
	feedback: Feedback<SummaryAnswer>;
}): ClaudeRequest {
	return {
		model: SUMMARY_MODEL,
		max_tokens: SUMMARY_MAX_TOKENS,
		system: [{ type: "text", text: instructions.render(), cache_control: { type: "ephemeral" } }],
		messages: buildConversation({ message, feedback, revision: summaryRevision }),
		output_config: { effort: SUMMARY_EFFORT, format: buildOutputFormat(schema) },
	};
}

/** The summary in Haiku's reply, read with its schema, the checks it fails, and its tokens. */
export function readSummaryAnswer(
	reply: Message,
	schema: z.ZodType<SummaryAnswer>,
): CheckedAnswer<SummaryAnswer> {
	const parsed = readAnswer(reply, schema);
	return { ...parsed, failed: failedChecks(parsed.answer.checks) };
}
