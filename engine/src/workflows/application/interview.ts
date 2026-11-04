import { log } from "@temporalio/workflow";
import { type ApplicationId, type InterviewId, safeAsync } from "@xhire/common";

import type { Applicant } from "@/activities/application";
import type { CallSection } from "@/interview/screening/fixed";
import {
	callPlan,
	callSections,
	PLAN_VERSION,
	type Plan,
	planKey,
	type StoredPlan,
} from "@/interview/screening/plan";
import { PLAN_MODEL } from "@/interview/shared";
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
	sendScreeningInvitation,
	settleCharge,
	storePlan,
	storePlanPrompt,
} from "@/workflows/application/activities";
import { draftPlan } from "@/workflows/application/drafting";
import { type ApplicationState, DAY_MS } from "@/workflows/application/state";
import { CALL_IDS, newInterviewId, newTxId } from "@/workflows/ids";

/**
 * The screening interview's phases. Every candidate advanced is invited while the job's budget
 * for the stage allows: the charge is held first, and holding waits, retried without end, while
 * the budget or the organisation's credit falls short (activities.ts, CREDIT). Then Sonnet
 * writes the plan, and the candidate is invited for INVITATION_DAYS and emailed. The charge is held
 * until the interview is over: settled when the agent ends it, cancelled when the invitation runs
 * out or no plan could be written.
 */

/** How long the candidate may take to join the interview, in days. */
export const INVITATION_DAYS = 7;

/** How long the invitation stays open, in ms: 7 × 86,400,000 = 604,800,000. */
export const INVITATION_MS = INVITATION_DAYS * DAY_MS;

/**
 * The inviting phase: holds the stage's charge, writes the plan, invites the candidate and emails
 * them. With no plan kept after MAX_PLAN_ATTEMPTS (interview/attempts.ts), or none Claude could give
 * (drafting.ts), the charge is cancelled and the candidate not invited. Any other failure cancels
 * the charge too, then fails the run as it failed.
 */
export async function inviteToScreening(state: ApplicationState): Promise<void> {
	/** Held first, so no plan is paid for without a slot to invite into. */
	const charge = await holdCharge({
		id: newTxId(),
		applicationId: state.applicationId,
		stage: "screening",
	});

	/** The plan and the invitation in D1: what it was invited to, or null with no plan to invite to. */
	const result = await safeAsync(async () => {
		const applicant = await loadApplication(state.applicationId);
		const interviewId = newInterviewId();
		const written = await writePlan(applicant, interviewId);
		if (written === null) return null;
		// The workflow's clock, which replays the same.
		const invitedAt = Date.now();
		const expiresAt = invitedAt + INVITATION_MS;
		await saveInterview({
			id: interviewId,
			applicationId: state.applicationId,
			kind: "screening",
			plan: written.key,
			invitedAt,
			expiresAt,
			sections: callSections(written.sections, CALL_IDS),
		});
		return { id: interviewId, expiresAt };
	});

	/** A failure leaves nothing to pay for. */
	if (result.errored()) {
		await cancelCharge(charge.id);
		throw result.error();
	}

	/** No plan: nothing to pay for, and nobody to email. */
	const invited = result.unwrap();
	if (invited === null) {
		await cancelCharge(charge.id);
		state.record("interview-uninvited", {});
		return;
	}

	/** Invited before the email goes, so whatever arrives while it is sent finds them invited. */
	state.record("interview-invited", { ...invited, chargeId: charge.id });
	await emailInvitation(state.applicationId);
}

/**
 * Emails the candidate their invitation. A send that fails for good, such as to a candidate with no
 * name or email, is logged and the run goes on: the invitation stands, and one email is not worth the
 * application.
 */
async function emailInvitation(applicationId: ApplicationId): Promise<void> {
	const sent = await safeAsync(() => sendScreeningInvitation(applicationId));
	if (sent.errored()) log.warn("Could not email the candidate", { error: sent.error() });
}

/** The plan kept. */
type Written = {
	/** Its key in the bucket. */
	key: string;
	/** The call's sections, Sonnet's then ours. */
	sections: CallSection[];
};

/**
 * Writes the interview's plan, in three steps:
 *
 *   1. read its sources, and keep the text Sonnet reads in the bucket;
 *   2. draft: ask Sonnet, and again with feedback while it breaks a rule (drafting.ts);
 *   3. keep the plan, with the call it makes (`storeScreeningPlan`).
 *
 * Null when no attempt kept every rule: the candidate is not invited.
 */
async function writePlan(applicant: Applicant, interviewId: InterviewId): Promise<Written | null> {
	/** Step 1: what Sonnet reads, kept before it is sent. */
	const message = await readPlanSources({ applicant, now: Date.now() });
	const prompt = promptKey(applicant.applicationId, "interviews", interviewId, "plan");
	await storePlanPrompt({ key: prompt, text: message });

	/** Step 2: the plan, or null once no attempt kept every rule. */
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

	/** Step 3: the plan, with the call it makes. */
	return await storeScreeningPlan({ applicant, interviewId, prompt }, plan);
}

/**
 * Keeps the plan in the bucket, for the agent to hold the call by: with the call's sections
 * (interview/screening/plan.ts, `callPlan`: Sonnet's, then ours), and how it was made.
 */
async function storeScreeningPlan(
	{
		applicant,
		interviewId,
		prompt,
	}: {
		/** The candidate the plan is for. */
		applicant: Applicant;
		/** The interview the plan is for. */
		interviewId: InterviewId;
		/** The key of the text Sonnet read. */
		prompt: string;
	},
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
