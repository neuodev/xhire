/**
 * What the ask-again loop (workflows/application/drafting.ts) and the activities that ask Claude agree
 * on. `A` is the answer, in its own ARQ schema (@xhire/common, arq.ts), such as an interview's plan.
 */
import type { MessageParam } from "@anthropic-ai/sdk/resources/messages";
import type { FailedCheck, Prompt } from "@xhire/common";
import type { ModelUsage } from "@xhire/db/schemas";

import type { TaskRequest } from "@/analysis/analyzed";
import type { Answered, Sent } from "@/clients/anthropic";

/** Claude's answer, read: the answer, the tokens it took, and the rules it breaks. */
export type CheckedAnswer<A> = Answered<A> & {
	/** The rules it breaks, with the reason for each; none for an answer to keep. */
	failed: FailedCheck[];
};

/**
 * What Claude is asked again with: its last answer and the rules that answer broke; null on the first
 * attempt. The rules go in the message and the schema stays the same, as a schema of its own per broken
 * rule made the grammar Claude compiles from it too large to accept.
 *
 *   { answer: <the last plan>, failed: [{ key: "grounded", rationale: "The AI question is generic." }] }
 */
export type Feedback<A> = Pick<CheckedAnswer<A>, "answer" | "failed"> | null;

/** What asking Claude did: answered at once (`direct`), or put the request in a batch. */
export type Asked<A> =
	| {
			/** Answered in the same call. */
			kind: "answered";
			/** What Claude answered, read and checked. */
			checked: CheckedAnswer<A>;
	  }
	| Extract<Sent, { kind: "batched" }>;

/** What each request for an answer is recorded as, in model_usage. */
export type AttemptUsage = Pick<TaskRequest, "model" | "task"> & Pick<ModelUsage, "phase">;

/**
 * The conversation so far: the sources, and when asked again, Claude's last answer as its own turn,
 * then the rules it broke, as `revision` words them. Cached up to the sources, the bulk of the input,
 * so asking again within the cache's five minutes reads them at a tenth of the price.
 *
 *   first:  user: <sources>
 *   again:  user: <sources>, assistant: <last answer>, user: <rules>
 */
export function buildConversation<A>({
	message,
	feedback,
	revision,
}: {
	/** The sources Claude reads. */
	message: string;
	/** The last answer and the rules it broke; null the first time. */
	feedback: Feedback<A>;
	/** The message that asks again, from the rules broken. */
	revision: Prompt<{ failed: FailedCheck[] }>;
}): MessageParam[] {
	const sources: MessageParam = {
		role: "user",
		content: [{ type: "text", text: message, cache_control: { type: "ephemeral" } }],
	};
	if (feedback === null) return [sources];
	return [
		sources,
		{ role: "assistant", content: JSON.stringify(feedback.answer) },
		{ role: "user", content: revision.render({ failed: feedback.failed }) },
	];
}
