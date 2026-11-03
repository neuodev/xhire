import { uuid4 } from "@temporalio/workflow";
import { safeAsync } from "@xhire/common";

import type { Applicant } from "@/activities/application";
import type { CallSection } from "@/interview/fixed";
import {
	callPlan,
	callSections,
	PLAN_MODEL,
	PLAN_VERSION,
	type Plan,
	planKey,
	type StoredPlan,
} from "@/interview/plan";
import { promptKey } from "@/screening/prompts";
import {
	askForPlan,
	cancelCharge,
	collectPlan,
	endInterview,
	expireInterview,
	holdCharge,
	loadApplication,
	readPlanSources,
	saveInterview,
	settleCharge,
	storePlan,
	storePlanPrompt,
} from "@/workflows/application/activities";
import { draftPlan } from "@/workflows/application/drafting";
import { type ApplicationState, DAY_MS } from "@/workflows/application/state";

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

/** How long the invitation stays open, in ms: 7 × 86,400,000 = 604,800,000. */
export const INVITATION_MS = INVITATION_DAYS * DAY_MS;

/**
 * The inviting phase: holds the stage's charge, writes the plan and invites the candidate. With
 * no plan kept after MAX_PLAN_ATTEMPTS (interview/attempts.ts), or none Claude could give
 * (drafting.ts), the charge is cancelled and the candidate not invited. Any other failure cancels
 * the charge too, then fails the run as it failed.
 */
export async function inviteToScreening(state: ApplicationState): Promise<void> {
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
		state.record("interview-uninvited", {});
		return;
	}
	state.record("interview-invited", { ...invited, chargeId: charge.id });
}

/** The plan kept: its key in the bucket, and the call's sections, Sonnet's then ours. */
type Written = { key: string; sections: CallSection[] };

/**
 * Writes the interview's plan, in three steps:
 *
 *   1. read its sources, and keep the text Sonnet reads in the bucket;
 *   2. draft: ask Sonnet, and again with feedback while it breaks a rule (drafting.ts);
 *   3. keep the plan, with the call it makes (`storeScreeningPlan`).
 *
 * Null when no attempt kept every rule: the candidate is not invited.
 */
async function writePlan(applicant: Applicant, interviewId: string): Promise<Written | null> {
	const message = await readPlanSources({ applicant, now: Date.now() });
	const prompt = promptKey(applicant.applicationId, "interviews", interviewId, "plan");
	await storePlanPrompt({ key: prompt, text: message });

	const plan = await draftPlan<Plan>(
		{
			applicant,
			interviewId,
			message,
			prompt,
			askForPlan,
			collectPlan: (batchId) => collectPlan({ batchId }),
		},
		{ attempt: 1, feedback: null },
	);
	if (plan === null) return null;
	return await storeScreeningPlan({ applicant, interviewId, prompt }, plan);
}

/**
 * Keeps the plan in the bucket, for the agent to hold the call by: with the call's sections
 * (interview/plan.ts, `callPlan`: Sonnet's, then ours), and how it was made.
 */
async function storeScreeningPlan(
	{ applicant, interviewId, prompt }: { applicant: Applicant; interviewId: string; prompt: string },
	plan: Plan,
): Promise<Written> {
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

/** The settling sub-phase, of either interview: records the agent's end, and settles its charge. */
export async function recordInterviewEnd(state: ApplicationState): Promise<void> {
	const interview = state.interview;
	if (interview?.status !== "settling") throw new Error("No interview is settling");
	await endInterview({ id: interview.id, reason: interview.reason, endedAt: Date.now() });
	await settleCharge(interview.chargeId);
	state.record("interview-closed", {});
}

/**
 * The cancelling sub-phase, of either interview: records that it ran out, and cancels the charge.
 * Unless D1 says the agent ended it after all, with a signal that never got through: the call
 * happened, so the charge is to settle instead, never to cancel.
 */
export async function recordInterviewExpiry(state: ApplicationState): Promise<void> {
	const interview = state.interview;
	if (interview?.status !== "cancelling") throw new Error("No interview is cancelling");
	const endReason = await expireInterview({ id: interview.id, endedAt: Date.now() });
	if (endReason !== null) {
		state.record("interview-unheard", { reason: endReason });
		return;
	}
	await cancelCharge(interview.chargeId);
	state.record("interview-closed", {});
}
