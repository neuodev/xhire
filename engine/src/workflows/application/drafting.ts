import { ActivityFailure, ApplicationFailure, log } from "@temporalio/workflow";
import {
	type ClaudeBatchId,
	type InterviewId,
	type InterviewKind,
	type RequestMode,
	safe,
	storage,
} from "@xhire/common";

import type { Applicant } from "@/activities/application";
import type { TaskRequest } from "@/analysis/analyzed";
import { type Asked, chooseNextStep, type Feedback, type PlanAnswer } from "@/interview/attempts";
import { PLAN_MODEL } from "@/interview/shared";
import { recordUsage } from "@/workflows/application/activities";
import { usageRows } from "@/workflows/application/usage";

/**
 * Drafting an interview's plan, whichever interview's (interview.ts, technical.ts): asking Sonnet,
 * and again with feedback while its plan breaks a rule, recording what each answer cost. `P` is the
 * plan, and each interview brings the activities that ask for its own.
 */

/** The failure a batch's request ends in when it is worth sending again (clients/anthropic.ts). */
const UNANSWERED = "BatchRequestUnanswered";

/**
 * The failures that leave an attempt at the plan with none, for good (clients/anthropic.ts):
 * Claude refused the request (a 400, such as a schema whose grammar is too large), declined to
 * answer, ran out of tokens, or answered outside the schema. Sending the same again gives the
 * same, so the candidate is not invited, as when no plan keeps every rule, and the application
 * goes on rather than the run failing.
 */
const NO_PLAN = new Set([
	"ClaudeRequestRejected",
	"ClaudeRefused",
	"ClaudeAnswerTruncated",
	"ClaudeAnswerUnreadable",
]);

/**
 * What drafting one interview's plan works from, attempt after attempt: the application, the
 * interview and its kind, the text Sonnet reads, the key that text is kept under
 * (…/interviews/<kind>/prompts/plan/prompt.txt), and the interview's own way to ask for its plan and to
 * collect a batched answer.
 */
export type Drafting<P> = {
	/** The application the plan is for. */
	applicant: Applicant;
	/** The interview the plan is for. */
	interviewId: InterviewId;
	/** Its kind, whose folder each attempt's request is kept in. */
	kind: InterviewKind;
	/** The text Sonnet reads. */
	message: string;
	/** The key that text is kept under: …/interviews/<kind>/prompts/plan/prompt.txt. */
	prompt: string;
	/** Asks for the interview's own plan. */
	askForPlan: (args: {
		/** Names the request in its batch. */
		interviewId: InterviewId;
		/** The text Sonnet reads. */
		message: string;
		/** The last plan and the rules it broke; null the first time. */
		feedback: Feedback<P>;
		/** Where the whole request is kept. */
		requestKey: string;
	}) => Promise<Asked<P>>;
	/** Collects a batched answer. */
	collectPlan: (batchId: ClaudeBatchId) => Promise<PlanAnswer<P>>;
};

/** Sonnet's answer, and how its request was sent, which prices it. */
type Answered<P> = {
	/** What Sonnet answered, read. */
	answer: PlanAnswer<P>;
	/** Direct or batch. */
	mode: RequestMode;
};

/**
 * One attempt at the plan, then what follows it (interview/attempts.ts, `chooseNextStep`): keep it,
 * or ask again, with the plan Sonnet wrote and the rules it broke, until MAX_PLAN_ATTEMPTS are spent.
 * Every answer's cost is recorded, kept or not. An attempt Claude can give no plan for (NO_PLAN)
 * gives up at once: null, as when no attempt is left.
 *
 *   attempt 1 → a plan breaking "grounded" → attempt 2, told so → a plan breaking none → kept
 *   attempt 1 → a plan breaking "must-minutes" → attempt 2, rejected with a 400 → null
 */
export async function draftPlan<P>(
	drafting: Drafting<P>,
	{
		attempt,
		feedback,
	}: {
		/** Which attempt this is, from 1. */
		attempt: number;
		/** The last plan and the rules it broke; null the first time. */
		feedback: Feedback<P>;
	},
): Promise<P | null> {
	/** Claude giving no plan ends it here; any other failure is the run's. */
	const asked = await safe(askSonnet(drafting, { attempt, feedback }));
	if (asked.errored()) {
		const error = asked.error();
		if (!isNoPlan(error)) throw error;
		// The activity's own failure, Claude's answer, under the "Activity task failed" wrapper.
		log.warn("Claude gave no plan", { attempt, error: error.cause?.message });
		return null;
	}

	/** Every answer's cost is recorded, kept or not. */
	const answered = asked.unwrap();
	if (answered !== null) await recordPlanUsage(drafting, answered);
	const answer = answered === null ? null : answered.answer;

	/** Keep it, give up, or ask again with what it broke. */
	const next = chooseNextStep({ attempt, feedback, answer });
	if (next.kind === "keep") return next.plan;
	if (next.kind === "give-up") {
		log.warn("No plan kept every rule", { attempt, failed: answer?.failed });
		return null;
	}
	log.warn("Asking Sonnet for the plan again", { attempt, failed: answer?.failed });
	return await draftPlan(drafting, { attempt: attempt + 1, feedback: next.feedback });
}

/**
 * One answer from Sonnet: at once (development), or batched and collected once its batch has
 * ended (production). Null when the batch ended without answering, which is worth asking again;
 * any other failure is thrown. The attempt's whole request is kept first, under its own key:
 *   attempt 2 → applications/<application>/interviews/<kind>/prompts/plan/attempt-2.json
 */
async function askSonnet<P>(
	{ applicant, interviewId, kind, message, askForPlan, collectPlan }: Drafting<P>,
	{
		attempt,
		feedback,
	}: {
		/** Which attempt this is, from 1. */
		attempt: number;
		/** The last plan and the rules it broke; null the first time. */
		feedback: Feedback<P>;
	},
): Promise<Answered<P> | null> {
	/** The attempt's own key: attempt 2 → …/prompts/plan/attempt-2.json. */
	const kept = storage.applications.interviews[kind].prompts.plan.attempt(
		applicant.applicationId,
		attempt,
	);

	/** Answered at once in development. */
	const asked = await askForPlan({ interviewId, message, feedback, requestKey: kept });
	if (asked.kind === "answered") return { answer: asked.answer, mode: "direct" };

	/** Batched in production: an unanswered batch is worth asking again, unlike other failures. */
	const collected = await safe(() => collectPlan(asked.batchId));
	if (!collected.errored()) return { answer: collected.unwrap(), mode: "batch" };
	const error = collected.error();
	if (isUnanswered(error)) return null;
	throw error;
}

/** Records what an answer cost (model_usage), as the interview's plan. */
async function recordPlanUsage<P>(
	{ applicant, prompt }: Drafting<P>,
	{ answer, mode }: Answered<P>,
): Promise<void> {
	const requests: TaskRequest[] = [
		{ model: PLAN_MODEL, mode, prompt, ...answer.tokens, task: "interview-plan" },
	];
	// The workflow's clock, which replays the same.
	await recordUsage(usageRows({ applicant, phase: "interview", requests, now: Date.now() }));
}

/** Whether an activity failed with one of NO_PLAN's failures. */
function isNoPlan(error: Error): error is ActivityFailure {
	if (!(error instanceof ActivityFailure)) return false;
	if (!(error.cause instanceof ApplicationFailure)) return false;
	return typeof error.cause.type === "string" && NO_PLAN.has(error.cause.type);
}

/** Whether an activity failed with BatchRequestUnanswered. */
function isUnanswered(error: Error): boolean {
	return (
		error instanceof ActivityFailure &&
		error.cause instanceof ApplicationFailure &&
		error.cause.type === UNANSWERED
	);
}
