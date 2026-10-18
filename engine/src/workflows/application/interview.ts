import { ActivityFailure, ApplicationFailure, log, uuid4 } from "@temporalio/workflow";
import { safeAsync } from "@xhire/common";

import type { Applicant } from "@/activities/application";
import type { Planned } from "@/activities/interview";
import type { Spent } from "@/screening/screened";
import {
	cancelCharge,
	collectPlan,
	endInterview,
	expireInterview,
	holdCharge,
	loadApplication,
	recordUsage,
	requestPlan,
	saveInterview,
	settleCharge,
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
		const plan = await writePlan(applicant, interviewId);
		if (plan === null) return null;
		// The workflow's clock, which replays the same.
		const invitedAt = Date.now();
		const expiresAt = invitedAt + INVITATION_MS;
		await saveInterview({
			id: interviewId,
			applicationId,
			kind: "screening",
			plan,
			invitedAt,
			expiresAt,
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
 * Asks Sonnet for the plan up to MAX_PLAN_ATTEMPTS times, recording what each request cost;
 * the key of the plan kept, or null when none was.
 */
async function writePlan(applicant: Applicant, interviewId: string): Promise<string | null> {
	for (let attempt = 1; attempt <= MAX_PLAN_ATTEMPTS; attempt++) {
		const planned = await askForPlan(applicant, interviewId);
		if (planned === null) {
			log.warn("The plan's batch ended unanswered", { attempt });
			continue;
		}
		const now = Date.now();
		const spent: Spent[] = [{ ...planned.request, task: "interview-plan" }];
		await recordUsage(usageRows({ applicant, phase: "interview", spent, now }));
		if (planned.kind === "planned") return planned.key;
		log.warn("Sonnet's plan broke a rule", { attempt, failed: planned.failed });
	}
	return null;
}

/**
 * One plan from Sonnet: answered at once (development), or batched and collected once its batch
 * has ended (production). Null when the batch ended without answering, which is worth asking
 * again; any other failure is thrown.
 */
async function askForPlan(applicant: Applicant, interviewId: string): Promise<Planned | null> {
	const now = Date.now();
	const requested = await requestPlan({ applicant, interviewId, now });
	if (requested.kind !== "batched") return requested;
	const { batchId } = requested;
	const { applicationId } = applicant;
	const collected = await safeAsync(() =>
		collectPlan({ batchId, applicationId, interviewId, now }),
	);
	if (!collected.errored()) return collected.unwrap();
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
