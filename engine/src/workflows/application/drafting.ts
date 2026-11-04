import { ActivityFailure, ApplicationFailure, log } from "@temporalio/workflow";
import { type RequestMode, safe } from "@xhire/common";

import type { Applicant } from "@/activities/application";
import type { TaskRequest, Usage } from "@/analysis/analyzed";
import { type Asked, chooseNextStep, type Feedback, type Reviewed } from "@/shared/attempts";
import { recordUsage } from "@/workflows/application/activities";
import { usageRows } from "@/workflows/application/usage";

/**
 * Drafting an answer Claude must keep its rules in, whatever it answers (an interview's plan:
 * interview.ts, technical.ts): asking Claude, and again with feedback while its answer breaks a rule,
 * recording what each answer cost. `A` is the answer, and each caller brings the activities that ask
 * for its own.
 */

/** The failure a batch's request ends in when it is worth sending again (clients/anthropic.ts). */
const UNANSWERED = "BatchRequestUnanswered";

/**
 * The failures that leave an attempt with no answer, for good (clients/anthropic.ts): Claude refused
 * the request (a 400, such as a schema whose grammar is too large), declined to answer, ran out of
 * tokens, or answered outside the schema. Sending the same again gives the same, so the caller goes on
 * without one, as when no answer keeps every rule, rather than the run failing.
 */
const NO_ANSWER = new Set([
	"ClaudeRequestRejected",
	"ClaudeRefused",
	"ClaudeAnswerTruncated",
	"ClaudeAnswerUnreadable",
]);

/**
 * What drafting one answer works from, attempt after attempt: the application, the keys the text
 * Claude reads and each attempt's whole request are kept under, what its requests are recorded as,
 * and the caller's own way to ask and to collect a batched answer.
 */
export type Drafting<A> = {
	/** The application the answer is for. */
	applicant: Applicant;
	/** The key the text Claude reads is kept under: …/prompts/plan/prompt.txt. */
	prompt: string;
	/** The key of an attempt's whole request: 2 → …/prompts/plan/attempt-2.json. */
	request: (attempt: number) => string;
	/** What each request is recorded as. */
	usage: Usage;
	/** Asks Claude, keeping the whole request under `requestKey` before it is sent. */
	ask: (args: {
		/** The last answer and the rules it broke; null the first time. */
		feedback: Feedback<A>;
		/** Where the whole request is kept. */
		requestKey: string;
	}) => Promise<Asked<A>>;
	/** Collects a batched answer. */
	collect: (batchId: string) => Promise<Reviewed<A>>;
};

/** Claude's answer, and how its request was sent, which prices it. */
type Answered<A> = {
	/** What Claude answered, read and reviewed. */
	reviewed: Reviewed<A>;
	/** Direct or batch. */
	mode: RequestMode;
};

/**
 * One attempt, then what follows it (shared/attempts.ts, `chooseNextStep`): keep its answer, or ask
 * again, with the answer Claude gave and the rules it broke, until MAX_ATTEMPTS are spent. Every
 * answer's cost is recorded, kept or not. An attempt Claude can give no answer for (NO_ANSWER) gives
 * up at once: null, as when no attempt is left.
 *
 *   attempt 1 → a plan breaking "grounded" → attempt 2, told so → a plan breaking none → kept
 *   attempt 1 → a plan breaking "must-minutes" → attempt 2, rejected with a 400 → null
 */
export async function draft<A>(
	drafting: Drafting<A>,
	{
		attempt,
		feedback,
	}: {
		/** Which attempt this is, from 1. */
		attempt: number;
		/** The last answer and the rules it broke; null the first time. */
		feedback: Feedback<A>;
	},
): Promise<A | null> {
	/** Claude giving no answer ends it here; any other failure is the run's. */
	const asked = await safe(askClaude(drafting, { attempt, feedback }));
	if (asked.errored()) {
		const error = asked.error();
		if (!isNoAnswer(error)) throw error;
		// The activity's own failure, Claude's answer, under the "Activity task failed" wrapper.
		log.warn("Claude gave no answer", {
			prompt: drafting.prompt,
			attempt,
			error: error.cause?.message,
		});
		return null;
	}

	/** Every answer's cost is recorded, kept or not. */
	const answered = asked.unwrap();
	if (answered !== null) await recordAnswerUsage(drafting, answered);
	const reviewed = answered === null ? null : answered.reviewed;

	/** Keep it, give up, or ask again with what it broke. */
	const next = chooseNextStep({ attempt, feedback, reviewed });
	if (next.kind === "keep") return next.answer;
	const failed = reviewed?.failed;
	if (next.kind === "give-up") {
		log.warn("No answer kept every rule", { prompt: drafting.prompt, attempt, failed });
		return null;
	}
	log.warn("Asking Claude again", { prompt: drafting.prompt, attempt, failed });
	return await draft(drafting, { attempt: attempt + 1, feedback: next.feedback });
}

/**
 * One answer from Claude: at once (development), or batched and collected once its batch has ended
 * (production). Null when the batch ended without answering, which is worth asking again; any other
 * failure is thrown. The attempt's whole request is kept first, under its own key:
 *   attempt 2 → applications/<application>/interviews/<kind>/prompts/plan/attempt-2.json
 */
async function askClaude<A>(
	{ request, ask, collect }: Drafting<A>,
	{
		attempt,
		feedback,
	}: {
		/** Which attempt this is, from 1. */
		attempt: number;
		/** The last answer and the rules it broke; null the first time. */
		feedback: Feedback<A>;
	},
): Promise<Answered<A> | null> {
	/** Answered at once in development. */
	const asked = await ask({ feedback, requestKey: request(attempt) });
	if (asked.kind === "answered") return { reviewed: asked.reviewed, mode: "direct" };

	/** Batched in production: an unanswered batch is worth asking again, unlike other failures. */
	const collected = await safe(collect(asked.batchId));
	if (!collected.errored()) return { reviewed: collected.unwrap(), mode: "batch" };
	const error = collected.error();
	if (isUnanswered(error)) return null;
	throw error;
}

/** Records what an answer cost (model_usage), as the drafting's usage says. */
async function recordAnswerUsage<A>(
	{ applicant, prompt, usage }: Drafting<A>,
	{ reviewed, mode }: Answered<A>,
): Promise<void> {
	const requests: TaskRequest[] = [
		{ model: usage.model, mode, prompt, ...reviewed.tokens, task: usage.task },
	];
	// The workflow's clock, which replays the same.
	await recordUsage(usageRows({ applicant, phase: usage.phase, requests, now: Date.now() }));
}

/** Whether an activity failed with one of NO_ANSWER's failures. */
function isNoAnswer(error: Error): error is ActivityFailure {
	if (!(error instanceof ActivityFailure)) return false;
	if (!(error.cause instanceof ApplicationFailure)) return false;
	return typeof error.cause.type === "string" && NO_ANSWER.has(error.cause.type);
}

/** Whether an activity failed with BatchRequestUnanswered. */
function isUnanswered(error: Error): boolean {
	return (
		error instanceof ActivityFailure &&
		error.cause instanceof ApplicationFailure &&
		error.cause.type === UNANSWERED
	);
}
