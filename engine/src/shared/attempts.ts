import type { MessageParam } from "@anthropic-ai/sdk/resources/messages";
import type { FailedCheck, Prompt } from "@xhire/common";

import type { Answered } from "@/clients/anthropic";

/**
 * Asking Claude for an answer that must keep its rules (ARQ, @xhire/common arq.ts): an attempt, and
 * what follows it. `A` is the answer, in its own schema: an interview's plan
 * (interview/screening/plan.ts, interview/technical/plan.ts). Pure, so the workflow decides with it
 * (workflows/application/drafting.ts).
 */

/**
 * What Claude is asked again with, when its answer broke a rule: that answer, and the rules it broke
 * with the reason for each. Null on the first attempt.
 *
 *   { answer: <the last plan>, failed: [{ key: "grounded", rationale: "The AI question is generic." }] }
 */
export type Feedback<A> = {
	/** The last answer. */
	answer: A;
	/** The rules it broke, with the reason for each. */
	failed: FailedCheck[];
} | null;

/**
 * Claude's answer, read (clients/anthropic.ts, `answerOf`) and reviewed: the answer and the tokens it
 * took, with the rules it breaks (none for one to keep). Asked again, Claude answers in the same
 * schema: the broken rules are in the message (`buildConversation`), as a schema of its own per broken
 * rule made the grammar Claude compiles from it too large to accept.
 */
export type Reviewed<A> = Answered<A> & {
	/** The rules it breaks; none for one to keep. */
	failed: FailedCheck[];
};

/** What asking Claude did: answered at once (`direct`), or put the request in a batch. */
export type Asked<A> =
	| {
			/** Answered in the same call. */
			kind: "answered";
			/** What Claude answered, read and reviewed. */
			reviewed: Reviewed<A>;
	  }
	| {
			/** Put in a batch, to collect later. */
			kind: "batched";
			/** The batch it went in. */
			batchId: string;
	  };

/** How many times Claude is asked before giving up: once, then once more with feedback. */
export const MAX_ATTEMPTS = 2;

/** What follows an attempt: keep its answer, ask again with this feedback, or give up. */
export type NextStep<A> =
	| {
			/** The answer keeps every rule. */
			kind: "keep";
			/** The answer to keep. */
			answer: A;
	  }
	| {
			/** Another attempt is left. */
			kind: "ask-again";
			/** What to ask it with. */
			feedback: Feedback<A>;
	  }
	| {
			/** No attempt is left. */
			kind: "give-up";
	  };

/**
 * What follows attempt number `attempt`, asked with `feedback`, which `reviewed` holds the answer to
 * (null when its batch ended unanswered):
 *
 *   attempt 1, an answer breaking no rule           → keep it
 *   attempt 1, an answer breaking "grounded"        → ask again, with that answer and that rule
 *   attempt 1, unanswered                           → ask again, with the same feedback (none)
 *   attempt 2, asked with feedback, unanswered      → give up: no attempt left
 *   attempt 2, an answer breaking a rule again      → give up
 *   attempt 2, an answer breaking no rule           → keep it
 */
export function chooseNextStep<A>({
	attempt,
	feedback,
	reviewed,
}: {
	/** Which attempt this was, from 1. */
	attempt: number;
	/** What it was asked with; null the first time. */
	feedback: Feedback<A>;
	/** What it answered; null when its batch ended unanswered. */
	reviewed: Reviewed<A> | null;
}): NextStep<A> {
	/** An answer breaking no rule is kept, on any attempt. */
	if (reviewed !== null && reviewed.failed.length === 0)
		return { kind: "keep", answer: reviewed.answer };

	/** Anything else on the last attempt gives up. */
	if (attempt >= MAX_ATTEMPTS) return { kind: "give-up" };

	/** Unanswered, nothing new to say: the same feedback again. */
	if (reviewed === null) return { kind: "ask-again", feedback };
	return { kind: "ask-again", feedback: { answer: reviewed.answer, failed: reviewed.failed } };
}

/** A broken rule, as a bullet of the message that asks again: "- grounded: The AI question is generic." */
export function formatBrokenRule({ key, rationale }: FailedCheck): string {
	return `- ${key}: ${rationale}`;
}

/**
 * The conversation so far: the sources, and when asked again, Claude's last answer as its own turn,
 * then the rules it broke, as `revision` words them.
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
	/**
	 * Cached up to the sources, the bulk of the input, so asking again within the cache's five
	 * minutes (development, direct) reads them at a tenth of the price.
	 */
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
