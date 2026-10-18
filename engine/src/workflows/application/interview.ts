import { ActivityFailure, ApplicationFailure, log, uuid4 } from "@temporalio/workflow";
import { type RequestMode, safeAsync } from "@xhire/common";

import type { Applicant } from "@/activities/application";
import type { CallSection } from "@/interview/fixed";
import {
	callPlan,
	callSections,
	PLAN_MODEL,
	PLAN_VERSION,
	type PlanAnswer,
	planKey,
	type StoredPlan,
} from "@/interview/plan";
import { promptKey } from "@/screening/prompts";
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

/**
 * How many plans Sonnet may write before the candidate is not invited: a plan that breaks a
 * rule, or a batch that ended without answering, is asked for once more.
 */
export const MAX_PLAN_ATTEMPTS = 2;

/** The failure a batch's request ends in when it is worth sending again (clients/anthropic.ts). */
const UNANSWERED = "BatchRequestUnanswered";

/**
 * The inviting phase: holds the stage's charge, writes the plan and invites the candidate. With
 * no plan after MAX_PLAN_ATTEMPTS, the charge is cancelled and the candidate not invited. Any
 * other failure cancels the charge too, then fails the run as it failed.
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
 * Writes the interview's plan: reads its sources, stores the text Sonnet reads, then asks Sonnet
 * up to MAX_PLAN_ATTEMPTS times, recording what each answer cost, and stores the first plan that
 * breaks no rule, with the call it makes (interview/plan.ts, `callPlan`: Sonnet's sections, then
 * ours). The key it is stored under and the call's sections, or null when no plan was kept.
 */
async function writePlan(
	applicant: Applicant,
	interviewId: string,
): Promise<{ key: string; sections: CallSection[] } | null> {
	const { applicationId } = applicant;
	const message = await readPlanSources({ applicant, now: Date.now() });
	const prompt = promptKey(applicationId, "interviews", interviewId, "plan");
	await storePlanPrompt({ key: prompt, text: message });

	for (let attempt = 1; attempt <= MAX_PLAN_ATTEMPTS; attempt++) {
		const answered = await answer(interviewId, message);
		if (answered === null) {
			log.warn("The plan's batch ended unanswered", { attempt });
			continue;
		}
		const { answer: planned, mode } = answered;
		// The workflow's clock, which replays the same.
		const now = Date.now();
		const spent: Spent[] = [
			{ model: PLAN_MODEL, mode, prompt, ...planned.tokens, task: "interview-plan" },
		];
		await recordUsage(usageRows({ applicant, phase: "interview", spent, now }));
		if (planned.failed.length > 0) {
			log.warn("Sonnet's plan broke a rule", { attempt, failed: planned.failed });
			continue;
		}
		const key = planKey(applicationId, interviewId);
		const sections = callPlan(planned.plan);
		const plan: StoredPlan = {
			version: PLAN_VERSION,
			model: PLAN_MODEL,
			prompt,
			createdAt: now,
			sections,
			plan: planned.plan,
		};
		await storePlan({ key, plan });
		return { key, sections };
	}
	return null;
}

/**
 * One answer from Sonnet, and how it was sent: at once (development), or batched and collected
 * once its batch has ended (production). Null when the batch ended without answering, which is
 * worth asking again; any other failure is thrown.
 */
async function answer(
	interviewId: string,
	message: string,
): Promise<{ answer: PlanAnswer; mode: RequestMode } | null> {
	const asked = await askForPlan({ interviewId, message });
	if (asked.kind === "answered") return { answer: asked.answer, mode: "direct" };
	const collected = await safeAsync(() => collectPlan(asked.batchId));
	if (!collected.errored()) return { answer: collected.unwrap(), mode: "batch" };
	const error = collected.error();
	if (unanswered(error)) return null;
	throw error;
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
