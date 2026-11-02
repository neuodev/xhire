import { log, uuid4 } from "@temporalio/workflow";
import { safeAsync, storage } from "@xhire/common";

import type { Applicant } from "@/activities/application";
import { PLAN_MODEL } from "@/interview/plan";
import {
	buildCallSections,
	PLAN_VERSION,
	type Plan,
	type StoredPlan,
} from "@/interview/technical/plan";
import { promptKey } from "@/screening/prompts";
import {
	archiveHead,
	askForTechnicalPlan,
	cancelCharge,
	collectTechnicalPlan,
	endInterview,
	expireInterview,
	holdCharge,
	loadApplication,
	readTechnicalPlanSources,
	saveInterview,
	sendTechnicalInvitation,
	settleCharge,
	storeTechnicalPlan,
	storeTechnicalPlanPrompt,
} from "@/workflows/application/activities";
import { draftPlan } from "@/workflows/application/drafting";
import { INVITATION_MS } from "@/workflows/application/interview";
import type { ApplicationState } from "@/workflows/application/state";

/**
 * The technical interview's phases. Once the assessment is evaluated and the candidate moves on,
 * the stage's charge is held, waiting for the credit as any stage's does. Its HEAD is then packed for
 * the call, Sonnet writes the plan, and the candidate is invited and emailed. The charge is held until
 * the interview is over: settled when the agent ends it, cancelled when the invitation runs out or no
 * plan could be written.
 */

/**
 * The inviting-to-technical phase. With no repository in the archive, no plan kept after
 * MAX_PLAN_ATTEMPTS, or none Claude could give, the charge is cancelled and the candidate not invited.
 * Any other failure cancels the charge too, then fails the run as it failed.
 */
export async function inviteToTechnical(state: ApplicationState): Promise<void> {
	const { applicationId } = state;
	const charge = await holdCharge({ id: uuid4(), applicationId, stage: "technical-interview" });
	const result = await safeAsync(() => prepareInterview(applicationId));
	if (result.errored()) {
		await cancelCharge(charge.id);
		throw result.error();
	}
	const invited = result.unwrap();
	if (invited === null) {
		await cancelCharge(charge.id);
		state.markTechnicalNotInvited();
		return;
	}
	state.markTechnicalInvited({ ...invited, chargeId: charge.id });
	await emailInvitation(applicationId);
}

/**
 * Packs the repository's HEAD, writes the plan and saves the interview: its id and when its
 * invitation runs out, or null when there is nothing to invite to.
 */
async function prepareInterview(
	applicationId: string,
): Promise<{ id: string; expiresAt: number } | null> {
	const archived = await archiveHead(applicationId);
	if (!archived) return null;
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
		kind: "technical",
		plan: written.key,
		invitedAt,
		expiresAt,
		// Named by the workflow's uuid4, which replays the same, so a retry writes the same rows.
		sections: buildCallSections(written.plan, uuid4),
	});
	return { id: interviewId, expiresAt };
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
	interviewId: string,
): Promise<{ key: string; plan: Plan } | null> {
	const sources = await readTechnicalPlanSources(applicant);
	if (sources === null) return null;
	const prompt = promptKey(applicant.applicationId, "interviews", interviewId, "plan");
	await storeTechnicalPlanPrompt({ key: prompt, text: sources.message });

	const plan = await draftPlan<Plan>(
		{
			applicant,
			interviewId,
			message: sources.message,
			prompt,
			askForPlan: (args) => askForTechnicalPlan({ ...args, files: sources.files }),
			collectPlan: (batchId) => collectTechnicalPlan({ batchId, files: sources.files }),
		},
		{ attempt: 1, feedback: null },
	);
	if (plan === null) return null;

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
async function emailInvitation(applicationId: string): Promise<void> {
	const sent = await safeAsync(() => sendTechnicalInvitation(applicationId));
	if (sent.errored()) log.warn("Could not email the candidate", { error: sent.error() });
}

/** The ending-technical phase: records the agent's end of it, and settles its charge. */
export async function endTechnical(state: ApplicationState): Promise<void> {
	const technical = state.technical;
	if (technical?.status !== "ending") throw new Error("No technical interview is ending");
	await endInterview({ id: technical.id, reason: technical.reason, endedAt: Date.now() });
	await settleCharge(technical.chargeId);
	state.markTechnicalClosed();
}

/** The expiring-technical phase: records that the invitation ran out, and cancels the charge. */
export async function expireTechnical(state: ApplicationState): Promise<void> {
	const technical = state.technical;
	if (technical?.status !== "expiring") throw new Error("No technical interview is expiring");
	await expireInterview({ id: technical.id, endedAt: Date.now() });
	await cancelCharge(technical.chargeId);
	state.markTechnicalClosed();
}
