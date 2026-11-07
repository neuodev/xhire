import { log, sleep } from "@temporalio/workflow";
import { type ApplicationId, type InterviewId, safe } from "@xhire/common";
import {
	determineScreeningRest,
	type InterviewSkipReason,
	type ScreeningRest,
} from "@xhire/db/schemas";

import type { Applicant } from "@/activities/application";
import type { ReadScreening } from "@/activities/interview/screening";
import { spentOn } from "@/analysis/analyzed";
import { LOOK_AGAIN_MS } from "@/interview/decide";
import { EVALUATE_AGAIN_MS, VERSION as EVALUATION_VERSION } from "@/interview/screening/criteria";
import type { CallSection } from "@/interview/screening/fixed";
import {
	callPlan,
	callSections,
	PLAN_VERSION,
	type Plan,
	planKey,
	type StoredPlan,
} from "@/interview/screening/plan";
import { buildSummary, findSkipReason } from "@/interview/screening/state";
import { PLAN_MODEL, PLAN_USAGE } from "@/interview/shared";
import { VERSION as SCORE_VERSION, scoreScreening } from "@/scoring/screening";
import type { Judgement } from "@/shared/judge";
import { promptKey } from "@/shared/prompts";
import {
	askForPlan,
	cancelCharge,
	collectPlan,
	endInterview,
	holdCharge,
	judgeScreening,
	loadApplication,
	readPlanSources,
	readScreeningEvidence,
	recordUsage,
	saveInterview,
	saveInterviewEvaluation,
	saveScore,
	sendInterviewInvitation,
	settleCharge,
	storePlan,
	storePlanPrompt,
} from "@/workflows/application/activities";
import { draft } from "@/workflows/application/drafting";
import {
	type ApplicationState,
	DAY_MS,
	type InterviewRunState,
	REMINDER_INTERVAL_MS,
} from "@/workflows/application/state";
import { startSummary } from "@/workflows/application/summary";
import { usageRows } from "@/workflows/application/usage";
import { CALL_IDS, newInterviewId, newTxId } from "@/workflows/ids";

/**
 * The screening interview's phases. Every candidate advanced is invited while the job's budget
 * for the stage allows: the charge is held first, and holding waits, retried without end, while
 * the budget or the organisation's credit falls short (activities.ts, CREDIT). Then Sonnet
 * writes the plan, and the candidate is invited for INVITATION_DAYS and emailed. The charge is held
 * until the interview is over, which the probe finds out (probe.ts): once it ended it is evaluated, and
 * the charge settled, or cancelled with nothing to evaluate, as when they never reached a question or no
 * plan could be written.
 */

/** How long the candidate may take to join the interview, in days. */
export const INVITATION_DAYS = 7;

/** How long the invitation stays open, in ms: 7 × 86,400,000 = 604,800,000. */
export const INVITATION_MS = INVITATION_DAYS * DAY_MS;

/**
 * The inviting phase: holds the stage's charge, writes the plan, invites the candidate and emails
 * them. With no plan kept after MAX_ATTEMPTS (shared/attempts.ts), or none Claude could give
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
	const result = await safe(async () => {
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

		/** Nothing can be due before the first reminder, unless something says to look. */
		return { id: interviewId, lookAt: invitedAt + REMINDER_INTERVAL_MS };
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
	const sent = await safe(sendInterviewInvitation({ applicationId, kind: "screening" }));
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
	const plan = await draft<Plan>(
		{
			applicant,
			prompt,
			usage: PLAN_USAGE,
			ask: (args) => askForPlan({ ...args, interviewId, message }),
			collect: (batchId) => collectPlan({ batchId }),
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

/**
 * Runs a closing step of the interview, then closes it. A step that fails never fails the run, as a
 * failed run has no timer left and would strand the candidate: it logs, waits, and the run comes back
 * to the same phase to try again. Each step is safe to run again.
 */
async function closeInterview(state: ApplicationState, step: () => Promise<void>): Promise<void> {
	const done = await safe(step);
	if (done.errored()) return await waitToTryAgain(done.error());
	state.record("interview-closed", {});
}

/** What a finished evaluation has to save: the evidence, and what Clef answered about it. */
type Judged = {
	/** The interview, the application's evidence of it. */
	read: ReadScreening;
	/** Why its evaluation was skipped; null when it was not. */
	skipped: InterviewSkipReason | null;
	/** What Clef answered; null when it was not asked. */
	judgement: Judgement | null;
};

/** Reads what the interview left and asks Clef about it, or says why there is nothing to ask. */
async function judgeEndedScreening(applicationId: ApplicationId): Promise<Judged> {
	const read = await readScreeningEvidence(applicationId);
	const skipped = findSkipReason(read.evidence);
	if (skipped !== null) return { read, skipped, judgement: null };
	const judgement = await judgeScreening({
		applicationId,
		interviewId: read.interviewId,
		evidence: read.evidence,
	});
	return { read, skipped, judgement };
}

/**
 * Saves the report, then its score and what it cost when Clef answered, and resolves the charge last, so a
 * charge settled always has a report behind it. Says where the interview rests:
 *
 *   Clef answered, covered          → settled, evaluated
 *   Clef answered, candidate-left   → settled, abandoned
 *   no question done, or no transcript → cancelled, completed
 */
async function saveScreeningEvaluation({
	applicationId,
	interview,
	judged,
}: {
	/** The application. */
	applicationId: ApplicationId;
	/** The interview, as the run follows it. */
	interview: Extract<InterviewRunState, { status: "evaluating" }>;
	/** What judging it found. */
	judged: Judged;
}): Promise<ScreeningRest> {
	// The workflow's clock, which replays the same.
	const now = Date.now();
	const judgement = judged.judgement;
	await saveInterviewEvaluation({
		interviewId: interview.id,
		version: EVALUATION_VERSION,
		report: {
			skipped: judged.skipped,
			summary: buildSummary(judged.read.evidence, interview.reason),
			answers: judgement === null ? {} : judgement.answers,
			prompt: judgement === null ? null : judgement.prompt,
		},
		createdAt: now,
	});
	if (judgement === null) {
		await cancelCharge(interview.chargeId);
		return "completed";
	}
	const applicant = await loadApplication(applicationId);
	await Promise.all([
		saveScore({
			applicationId,
			stage: "screening",
			version: SCORE_VERSION,
			...scoreScreening(judgement.answers),
			flags: [],
			createdAt: now,
		}),
		recordUsage(
			usageRows({
				applicant,
				phase: "interview",
				spent: spentOn("screening-evaluation", judgement),
				now,
			}),
		),
	]);
	await settleCharge(interview.chargeId);
	return determineScreeningRest({ evaluated: true, reason: interview.reason });
}

/**
 * The evaluating sub-phase, of the screening interview: records its end, judges it, saves what that found,
 * resolves its charge (docs/interview/screening/evaluation.md), and, once Clef judged it, starts its summary
 * without waiting for it (summary.ts). A call cannot be held again, so no
 * failure fails the run or cancels the charge:
 *
 *   the end or the save fails  → logged, and this phase tried again in 5 minutes
 *   reading or Clef fails      → logged as an error, the charge left pending, and this phase tried again
 *                                in an hour, so it recovers by itself once Clef or a fix is back
 */
export async function evaluateScreening(state: ApplicationState): Promise<void> {
	const interview = state.interview;
	if (interview?.status !== "evaluating") throw new Error("No interview is evaluating");
	const applicationId = state.applicationId;

	/** Written first, so the row says it is over whatever happens next. */
	const ended = await safe(
		endInterview({ id: interview.id, reason: interview.reason, endedAt: Date.now() }),
	);
	if (ended.errored()) return await waitToTryAgain(ended.error());

	const judged = await safe(judgeEndedScreening(applicationId));
	if (judged.errored()) {
		log.error("Could not evaluate the interview", { id: interview.id, error: judged.error() });
		await sleep(EVALUATE_AGAIN_MS);
		return;
	}

	const saved = await safe(
		saveScreeningEvaluation({ applicationId, interview, judged: judged.unwrap() }),
	);
	if (saved.errored()) return await waitToTryAgain(saved.error());
	const rest = saved.unwrap();
	if (rest !== "completed") await startSummary({ applicationId, subject: "screening" });
	state.record("interview-evaluated", { rest });
}

/** Logs what failed and waits, so the run comes back to the same phase to try again. */
async function waitToTryAgain(error: Error): Promise<void> {
	log.warn("Could not close the interview", { error });
	await sleep(LOOK_AGAIN_MS);
}

/** The settling sub-phase, of the technical interview: records the end, and settles its charge. */
export async function recordInterviewEnd(state: ApplicationState): Promise<void> {
	const interview = state.interview;
	if (interview?.status !== "settling") throw new Error("No interview is settling");
	await closeInterview(state, async () => {
		await endInterview({ id: interview.id, reason: interview.reason, endedAt: Date.now() });
		await settleCharge(interview.chargeId);
	});
}

/**
 * The cancelling sub-phase, of either interview: they never reached a question in time, which D1
 * already says, so all that is left is to cancel the charge.
 */
export async function cancelInterviewCharge(state: ApplicationState): Promise<void> {
	const interview = state.interview;
	if (interview?.status !== "cancelling") throw new Error("No interview is cancelling");
	await closeInterview(state, () => cancelCharge(interview.chargeId));
}
