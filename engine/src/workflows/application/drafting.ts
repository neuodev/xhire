/**
 * Getting an answer from Claude that keeps its rules, whatever the answer is (an interview's plan:
 * interview.ts, technical.ts). Each attempt asks Claude and records what it cost; an answer that breaks
 * a rule is sent back with what it broke. `A` is the answer, and each caller brings its own way to ask.
 */
import { ActivityFailure, ApplicationFailure, log } from "@temporalio/workflow";
import { type ClaudeBatchId, type RequestMode, safe } from "@xhire/common";

import type { Applicant } from "@/activities/application";
import type { TaskRequest } from "@/analysis/analyzed";
import type { Asked, AttemptUsage, CheckedAnswer, Feedback } from "@/shared/attempts";
import { recordUsage } from "@/workflows/application/activities";
import { usageRows } from "@/workflows/application/usage";

/** How many times Claude is asked before giving up: once, then once more. */
const MAX_ATTEMPTS = 2;

/** The failure worth another attempt: a batch that ended without answering (clients/anthropic.ts). */
const WORTH_ASKING_AGAIN: ReadonlySet<string> = new Set(["BatchRequestUnanswered"]);

/**
 * The failures that leave no answer, for good (clients/anthropic.ts): Claude refused the request (a
 * 400, such as a schema whose grammar is too large), declined to answer, ran out of tokens, or answered
 * outside the schema. Sending the same again gives the same, so the caller goes on without one.
 */
const NO_ANSWER: ReadonlySet<string> = new Set([
	"ClaudeRequestRejected",
	"ClaudeRefused",
	"ClaudeAnswerTruncated",
	"ClaudeAnswerUnreadable",
]);

/** One attempt at the answer. */
type Attempt<A> = {
	/** Which attempt this is, from 1. */
	number: number;
	/** The last answer and the rules it broke; null until one has. */
	feedback: Feedback<A>;
};

/** What getting one answer works from. */
export type Drafting<A> = {
	/** The application the answer is for. */
	applicant: Applicant;
	/** The key of the text Claude reads: …/prompts/plan/prompt.txt. */
	prompt: string;
	/** What each request is recorded as. */
	usage: AttemptUsage;
	/** Asks Claude for the answer. */
	ask: (attempt: Attempt<A>) => Promise<Asked<A>>;
	/** Collects a batched answer. */
	collect: (batchId: ClaudeBatchId) => Promise<CheckedAnswer<A>>;
};

/** Claude's answer, and how its request was sent, which prices it. */
type Answered<A> = {
	/** What Claude answered, read and checked. */
	checked: CheckedAnswer<A>;
	/** Direct or batch. */
	mode: RequestMode;
};

/**
 * The first answer that keeps every rule; null when no attempt gave one:
 *
 *   attempt 1 breaks "grounded" → attempt 2, told so, breaks none → that answer
 *   attempt 1's batch ends unanswered → attempt 2, told nothing new
 *   attempt 1 breaks a rule → attempt 2 breaks one too → null
 *   Claude rejects the request with a 400 → null at once
 */
export async function draftAnswer<A>(drafting: Drafting<A>): Promise<A | null> {
	/** What the next attempt is told; nothing yet. */
	let feedback: Feedback<A> = null;

	for (let number = 1; number <= MAX_ATTEMPTS; number += 1) {
		/** Without an answer, the failure says whether to go on, stop, or fail the run. */
		const asked = await safe(askClaude(drafting, { number, feedback }));
		if (asked.errored()) {
			const error = asked.error();
			if (failedWith(error, WORTH_ASKING_AGAIN)) continue;
			if (!failedWith(error, NO_ANSWER)) throw error;
			log.warn("Claude gave no answer", { number, error });
			return null;
		}

		/** Every answer's cost is recorded, kept or not. */
		const answered: Answered<A> = asked.unwrap();
		await recordCost(drafting, answered);

		/** Kept if it breaks no rule; otherwise the next attempt is told what it broke. */
		if (answered.checked.failed.length === 0) return answered.checked.answer;
		feedback = answered.checked;
	}

	log.warn("No answer kept every rule", { failed: feedback?.failed });
	return null;
}

/** One answer from Claude: at once in development, or once its batch has ended in production. */
async function askClaude<A>(drafting: Drafting<A>, attempt: Attempt<A>): Promise<Answered<A>> {
	const asked = await drafting.ask(attempt);
	if (asked.kind === "answered") return { checked: asked.checked, mode: "direct" };
	return { checked: await drafting.collect(asked.batchId), mode: "batch" };
}

/** Records what an answer cost (model_usage), on the workflow's clock, which replays the same. */
async function recordCost<A>(
	{ applicant, prompt, usage }: Drafting<A>,
	{ checked, mode }: Answered<A>,
): Promise<void> {
	const requests: TaskRequest[] = [
		{ model: usage.model, mode, prompt, ...checked.tokens, task: usage.task },
	];
	await recordUsage(usageRows({ applicant, phase: usage.phase, requests, now: Date.now() }));
}

/** Whether an activity failed with one of these failure types. */
function failedWith(error: Error, types: ReadonlySet<string>): boolean {
	if (!(error instanceof ActivityFailure) || !(error.cause instanceof ApplicationFailure))
		return false;
	return typeof error.cause.type === "string" && types.has(error.cause.type);
}
