import { ActivityFailure, ApplicationFailure, log, uuid4 } from "@temporalio/workflow";
import { type RequestMode, safeAsync } from "@xhire/common";

import type { Applicant } from "@/activities/application";
import type { CallSection } from "@/interview/fixed";
import {
	afterAttempt,
	callPlan,
	callSections,
	type Feedback,
	PLAN_MODEL,
	PLAN_VERSION,
	type Plan,
	type PlanAnswer,
	planKey,
	type StoredPlan,
} from "@/interview/plan";
import { promptKey, requestKey } from "@/screening/prompts";
import type { Spent } from "@/screening/screened";
import {
	askForPlan,
	cancelCharge,
	collectPlan,
	endInterview,
	expireInterview,
	holdCharge,
	loadApplication,
	readPlanSources,
	recordUsage,
	saveInterview,
	settleCharge,
	storePlan,
	storePlanPrompt,
} from "@/workflows/application/activities";
import type { ApplicationState } from "@/workflows/application/state";
import { usageRows } from "@/workflows/application/usage";

/**
 * The screening interview's phases. Every screened candidate is invited while the job's budget
 * for the stage allows: the charge is held first, and holding waits, retried without end, while
 * the budget or the organisation's credit falls short (activities.ts, CREDIT). Then Sonnet
 * writes the plan, and the candidate is invited for INVITATION_DAYS. The charge is held until
 * the interview is over: settled when the agent ends it, cancelled when the invitation runs out
 * or no plan could be written.
 */

/** How long the candidate may take to join the interview, in days. */
export const INVITATION_DAYS = 7;

/** A day, in ms. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** How long the invitation stays open, in ms: 7 × 86,400,000 = 604,800,000. */
export const INVITATION_MS = INVITATION_DAYS * DAY_MS;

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
 * The inviting phase: holds the stage's charge, writes the plan and invites the candidate. With
 * no plan kept after MAX_PLAN_ATTEMPTS (interview/plan.ts), or none Claude could give (NO_PLAN),
 * the charge is cancelled and the candidate not invited. Any other failure cancels the charge
 * too, then fails the run as it failed.
 */
export async function invite(state: ApplicationState): Promise<void> {
	const { applicationId } = state;
	const charge = await holdCharge({ id: uuid4(), applicationId, stage: "screening-interview" });
	const result = await safeAsync(async () => {
		const applicant = await loadApplication(applicationId);
		const interviewId = uuid4();
		const written = await writePlan(applicant, interviewId);
		if (written === null) return null;
		// The workflow's clock, which replays the same.
		const invitedAt = Date.now();
		const expiresAt = invitedAt + INVITATION_MS;
		await saveInterview({
			id: interviewId,
			applicationId,
			kind: "screening",
			plan: written.key,
			invitedAt,
			expiresAt,
			// Named by the workflow's uuid4, which replays the same, so a retry writes the same rows.
			sections: callSections(written.sections, uuid4),
		});
		return { id: interviewId, expiresAt };
	});
	if (result.errored()) {
		await cancelCharge(charge.id);
		throw result.error();
	}
	const invited = result.unwrap();
	if (invited === null) {
		await cancelCharge(charge.id);
		state.markNotInvited();
		return;
	}
	state.markInvited({ ...invited, chargeId: charge.id });
}

/**
 * What writing one interview's plan works from, attempt after attempt: the application, the
 * interview, the text Sonnet reads, and the key that text is kept under (prompts/…/plan.txt).
 */
type Drafting = { applicant: Applicant; interviewId: string; message: string; prompt: string };

/** The plan kept: its key in the bucket, and the call's sections, Sonnet's then ours. */
type Written = { key: string; sections: CallSection[] };

/**
 * Writes the interview's plan, in three steps:
 *
 *   1. read its sources, and keep the text Sonnet reads in the bucket;
 *   2. draft: ask Sonnet, and again with feedback while it breaks a rule (`draft`);
 *   3. keep the plan, with the call it makes (`keep`).
 *
 * Null when no attempt kept every rule: the candidate is not invited.
 */
async function writePlan(applicant: Applicant, interviewId: string): Promise<Written | null> {
	const message = await readPlanSources({ applicant, now: Date.now() });
	const prompt = promptKey(applicant.applicationId, "interviews", interviewId, "plan");
	await storePlanPrompt({ key: prompt, text: message });
	const drafting: Drafting = { applicant, interviewId, message, prompt };

	const plan = await draft(drafting, { attempt: 1, feedback: null });
	if (plan === null) return null;
	return await keep(drafting, plan);
}

/**
 * One attempt at the plan, then what follows it (interview/plan.ts, `afterAttempt`): keep it, or
 * ask again, with the plan Sonnet wrote and the rules it broke, until MAX_PLAN_ATTEMPTS are spent.
 * Every answer's cost is recorded, kept or not. An attempt Claude can give no plan for (NO_PLAN)
 * gives up at once: null, as when no attempt is left.
 *
 *   attempt 1 → a plan breaking "grounded" → attempt 2, told so → a plan breaking none → kept
 *   attempt 1 → a plan breaking "must-minutes" → attempt 2, rejected with a 400 → null
 */
async function draft(
	drafting: Drafting,
	{ attempt, feedback }: { attempt: number; feedback: Feedback },
): Promise<Plan | null> {
	const asked = await safeAsync(() => askSonnet(drafting, { attempt, feedback }));
	if (asked.errored()) {
		const error = asked.error();
		if (!noPlan(error)) throw error;
		// The activity's own failure, Claude's answer, under the "Activity task failed" wrapper.
		log.warn("Claude gave no plan", { attempt, error: error.cause?.message });
		return null;
	}
	const answered = asked.unwrap();
	if (answered !== null) await recordSpent(drafting, answered);
	const answer = answered === null ? null : answered.answer;

	const next = afterAttempt({ attempt, feedback, answer });
	switch (next.kind) {
		case "keep":
			return next.plan;
		case "give-up":
			log.warn("No plan kept every rule", { attempt, failed: answer?.failed });
			return null;
		case "ask-again":
			log.warn("Asking Sonnet for the plan again", { attempt, failed: answer?.failed });
			return await draft(drafting, { attempt: attempt + 1, feedback: next.feedback });
	}
}

/** Sonnet's answer, and how its request was sent, which prices it. */
type Answered = { answer: PlanAnswer; mode: RequestMode };

/**
 * One answer from Sonnet: at once (development), or batched and collected once its batch has
 * ended (production). Null when the batch ended without answering, which is worth asking again;
 * any other failure is thrown. The attempt's whole request is kept first, under its own key:
 *   attempt 2 → prompts/<application>/interviews/<id>/plan-attempt-2.request.json
 */
async function askSonnet(
	{ applicant, interviewId, message }: Drafting,
	{ attempt, feedback }: { attempt: number; feedback: Feedback },
): Promise<Answered | null> {
	const name = `plan-attempt-${attempt}`;
	const kept = requestKey(promptKey(applicant.applicationId, "interviews", interviewId, name));
	const asked = await askForPlan({ interviewId, message, feedback, requestKey: kept });
	if (asked.kind === "answered") return { answer: asked.answer, mode: "direct" };
	const collected = await safeAsync(() => collectPlan({ batchId: asked.batchId }));
	if (!collected.errored()) return { answer: collected.unwrap(), mode: "batch" };
	const error = collected.error();
	if (unanswered(error)) return null;
	throw error;
}

/** Records what an answer cost (model_usage), as the interview's plan. */
async function recordSpent({ applicant, prompt }: Drafting, { answer, mode }: Answered) {
	const spent: Spent[] = [
		{ model: PLAN_MODEL, mode, prompt, ...answer.tokens, task: "interview-plan" },
	];
	// The workflow's clock, which replays the same.
	await recordUsage(usageRows({ applicant, phase: "interview", spent, now: Date.now() }));
}

/**
 * Keeps the plan in the bucket, for the agent to hold the call by: with the call's sections
 * (interview/plan.ts, `callPlan`: Sonnet's, then ours), and how it was made.
 */
async function keep({ applicant, interviewId, prompt }: Drafting, plan: Plan): Promise<Written> {
	const key = planKey(applicant.applicationId, interviewId);
	const sections = callPlan(plan);
	const stored: StoredPlan = {
		version: PLAN_VERSION,
		model: PLAN_MODEL,
		prompt,
		// The workflow's clock, which replays the same.
		createdAt: Date.now(),
		sections,
		plan,
	};
	await storePlan({ key, plan: stored });
	return { key, sections };
}

/** Whether an activity failed with one of NO_PLAN's failures. */
function noPlan(error: Error): error is ActivityFailure {
	if (!(error instanceof ActivityFailure)) return false;
	if (!(error.cause instanceof ApplicationFailure)) return false;
	const { type } = error.cause;
	return typeof type === "string" && NO_PLAN.has(type);
}

/** Whether an activity failed with BatchRequestUnanswered. */
function unanswered(error: Error): boolean {
	return (
		error instanceof ActivityFailure &&
		error.cause instanceof ApplicationFailure &&
		error.cause.type === UNANSWERED
	);
}

/** The ending-interview phase: records the agent's end of it, and settles its charge. */
export async function complete(state: ApplicationState): Promise<void> {
	const interview = state.interview;
	if (interview?.status !== "ending") throw new Error("No interview is ending");
	await endInterview({ id: interview.id, reason: interview.reason, endedAt: Date.now() });
	await settleCharge(interview.chargeId);
	state.markClosed();
}

/** The expiring-interview phase: records that the invitation ran out, and cancels the charge. */
export async function lapse(state: ApplicationState): Promise<void> {
	const interview = state.interview;
	if (interview?.status !== "expiring") throw new Error("No interview is expiring");
	await expireInterview({ id: interview.id, endedAt: Date.now() });
	await cancelCharge(interview.chargeId);
	state.markClosed();
}
