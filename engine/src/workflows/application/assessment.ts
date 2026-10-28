import { log, uuid4 } from "@temporalio/workflow";
import { safeAsync } from "@xhire/common";
import type { AssessmentEmail } from "@/activities/assessment";
import {
	archiveIssues,
	archiveRepository,
	holdCharge,
	inviteToAssessment,
	markAttemptDormant,
	sendAssessmentEmail,
} from "@/workflows/application/activities";
import { withinLimits } from "@/workflows/application/github";
import type { ApplicationState } from "@/workflows/application/state";

/**
 * The assessment's phases. The candidate is invited and emailed, with no charge held, then
 * reminded on the workflow's durable timers: to start it until they open it, then to submit it,
 * at most MAX_REMINDERS each, before the attempt is marked dormant (state.ts). Once a submission
 * is accepted, the candidate is emailed its receipt and the stage's charge is held, then the
 * repository archived; settling the charge comes with the evaluation.
 */

/** The inviting-to-assessment phase: invites the candidate and emails the invitation. */
export async function assignAssessment(state: ApplicationState): Promise<void> {
	const { applicationId } = state;
	// The workflow's clock, which replays the same.
	const invitedAt = await inviteToAssessment({ applicationId, invitedAt: Date.now() });
	// Invited before the email goes, so an opening or a submission while it is sent is kept.
	state.markAttemptInvited(invitedAt);
	await emailCandidate(state, { template: "assessment" });
}

/** The reminding phase: emails the reminder due on the attempt's line. */
export async function remindOfAssessment(state: ApplicationState): Promise<void> {
	const { line } = invitedAttempt(state);
	await emailCandidate(state, { template: "reminder", line });
	state.markReminded(line);
}

/** The marking-dormant phase: the reminders went unanswered, so the attempt is dormant. */
export async function giveUpOnAssessment(state: ApplicationState): Promise<void> {
	const { line } = invitedAttempt(state);
	// The workflow's clock, which replays the same.
	await markAttemptDormant({ applicationId: state.applicationId, dormantAt: Date.now(), line });
	state.markDormant(line);
}

/**
 * The holding-assessment phase: emails the candidate their receipt, then holds the stage's price,
 * waiting, however long it takes, until the organisation has the credit. The receipt goes first,
 * so it never waits on the credit. The charge's id comes from the workflow's uuid4, which replays
 * the same, so a retried hold finds the charge it made.
 */
export async function chargeAssessment(state: ApplicationState): Promise<void> {
	const { applicationId } = state;
	await emailCandidate(state, { template: "submission" });
	const charge = await holdCharge({ id: uuid4(), applicationId, stage: "assessment" });
	state.markAttemptCharged(charge.id);
}

/**
 * The archiving-assessment phase: archives the submitted repository, and its issues and pull
 * requests, side by side, waiting out GitHub's rate limit (github.ts, `withinLimits`). An archive
 * that fails for good, such as of a repository gone private, is logged and the run goes on.
 */
export async function archiveAssessment(state: ApplicationState): Promise<void> {
	const { applicationId } = state;
	const archived = await Promise.allSettled([
		archiveRepository(applicationId),
		withinLimits(() => archiveIssues(applicationId)),
	]);
	for (const result of archived)
		if (result.status === "rejected")
			log.warn("Could not archive the repository", { applicationId, error: result.reason });
	state.markAttemptArchived();
}

/**
 * Emails the candidate about the assessment. A send that fails for good, such as to a candidate
 * with no name or email, is logged and the run goes on: one email is not worth the application.
 */
async function emailCandidate(state: ApplicationState, email: AssessmentEmail): Promise<void> {
	const { applicationId } = state;
	const sent = await safeAsync(() => sendAssessmentEmail({ applicationId, email }));
	if (sent.errored()) log.warn("Could not email the candidate", { email, error: sent.error() });
}

/** The attempt the candidate is invited to; a phase that runs without one is a bug. */
function invitedAttempt(state: ApplicationState) {
	const { attempt } = state;
	if (attempt?.status !== "invited") throw new Error("No attempt is invited");
	return attempt;
}
