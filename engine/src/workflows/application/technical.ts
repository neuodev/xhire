import { log } from "@temporalio/workflow";
import { type ApplicationId, type InterviewId, safe, storage } from "@xhire/common";

import type { Applicant } from "@/activities/application";
import { PLAN_MODEL, PLAN_USAGE } from "@/interview/shared";
import {
	buildCallSections,
	PLAN_VERSION,
	type Plan,
	type StoredPlan,
} from "@/interview/technical/plan";
import { promptKey } from "@/shared/prompts";
import {
	archiveHead,
	askForTechnicalPlan,
	cancelCharge,
	collectTechnicalPlan,
	holdCharge,
	loadApplication,
	readTechnicalPlanSources,
	saveInterview,
	sendInterviewInvitation,
	storeTechnicalPlan,
	storeTechnicalPlanPrompt,
} from "@/workflows/application/activities";
import { draft } from "@/workflows/application/drafting";
import { INVITATION_MS } from "@/workflows/application/interview";
import { type ApplicationState, REMINDER_INTERVAL_MS } from "@/workflows/application/state";
import { CALL_IDS, newInterviewId, newTxId } from "@/workflows/ids";

/**
 * The technical interview's phases. Once the assessment is evaluated and the candidate moves on,
 * the stage's charge is held, waiting for the credit as any stage's does. Its HEAD is then packed for
 * the call, Sonnet writes the plan, and the candidate is invited and emailed. The charge is held until
 * the interview is over, which the probe finds out (probe.ts): settled when it ended, cancelled when
 * they never reached a question or no plan could be written.
 */

/**
 * The inviting-to-technical phase. With no repository in the archive, no plan kept after
 * MAX_ATTEMPTS, or none Claude could give, the charge is cancelled and the candidate not invited.
 * Any other failure cancels the charge too, then fails the run as it failed.
 */
export async function inviteToTechnical(state: ApplicationState): Promise<void> {
	/** Held first, so no plan is paid for without a slot to invite into. */
	const charge = await holdCharge({
		id: newTxId(),
		applicationId: state.applicationId,
		stage: "technical",
	});
	const result = await safe(prepareInterview(state.applicationId));

	/** A failure leaves nothing to pay for. */
	if (result.errored()) {
		await cancelCharge(charge.id);
		throw result.error();
	}

	/** Nothing to invite to: nothing to pay for, and nobody to email. */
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
 * Packs the repository's HEAD, writes the plan and saves the interview: its id and when its
 * invitation runs out, or null when there is nothing to invite to.
 */
async function prepareInterview(applicationId: ApplicationId): Promise<{
	/** The interview invited to. */
	id: InterviewId;
	/** When to look at it first, in ms since the epoch. */
	lookAt: number;
} | null> {
	/** The repository the call reads, without which there is nothing to ask about. */
	const archived = await archiveHead(applicationId);
	if (!archived) return null;

	/** The plan, under the id the interview is saved with. */
	const applicant = await loadApplication(applicationId);
	const interviewId = newInterviewId();
	const written = await writePlan(applicant, interviewId);
	if (written === null) return null;

	/** The invitation, open for INVITATION_MS. */
	// The workflow's clock, which replays the same.
	const invitedAt = Date.now();
	await saveInterview({
		id: interviewId,
		applicationId,
		kind: "technical",
		plan: written.key,
		invitedAt,
		expiresAt: invitedAt + INVITATION_MS,
		sections: buildCallSections(written.plan, CALL_IDS),
	});

	/** Nothing can be due before the first reminder, unless something says to look. */
	return { id: interviewId, lookAt: invitedAt + REMINDER_INTERVAL_MS };
}

/**
 * Writes the interview's plan, in three steps:
 *
 *   1. read its sources, and keep the text Sonnet reads in the bucket;
 *   2. draft: ask Sonnet, and again with feedback while it breaks a rule (drafting.ts);
 *   3. keep the plan, and how it was made.
 *
 * Null when the archive holds no repository, or no attempt kept every rule.
 */
async function writePlan(
	applicant: Applicant,
	interviewId: InterviewId,
): Promise<{
	/** The plan's key in the bucket. */
	key: string;
	/** The plan. */
	plan: Plan;
} | null> {
	/** Step 1: what Sonnet reads, kept before it is sent. */
	const sources = await readTechnicalPlanSources(applicant);
	if (sources === null) return null;
	const prompt = promptKey(applicant.applicationId, "interviews", interviewId, "plan");
	await storeTechnicalPlanPrompt({ key: prompt, text: sources.message });

	/** Step 2: the plan, or null once no attempt kept every rule. */
	const plan = await draft<Plan>(
		{
			applicant,
			prompt,
			usage: PLAN_USAGE,
			ask: (args) =>
				askForTechnicalPlan({
					...args,
					interviewId,
					message: sources.message,
					files: sources.files,
				}),
			collect: (batchId) => collectTechnicalPlan({ batchId, files: sources.files }),
		},
		{ attempt: 1, feedback: null },
	);
	if (plan === null) return null;

	/** Step 3: the plan, and how it was made. */
	const key = storage.plans.plan(applicant.applicationId, interviewId);
	const stored: StoredPlan = {
		version: PLAN_VERSION,
		model: PLAN_MODEL,
		prompt,
		// The workflow's clock, which replays the same.
		createdAt: Date.now(),
		plan,
	};
	await storeTechnicalPlan({ key, plan: stored });
	return { key, plan };
}

/**
 * Emails the candidate their invitation. A send that fails for good is logged and the run goes on:
 * the invitation stands, and one email is not worth the application.
 */
async function emailInvitation(applicationId: ApplicationId): Promise<void> {
	const sent = await safe(sendInterviewInvitation({ applicationId, kind: "technical" }));
	if (sent.errored()) log.warn("Could not email the candidate", { error: sent.error() });
}
