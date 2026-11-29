import type { Stage } from "@xhire/common";
import type {
	ApplicationFullState,
	AssessmentSubmission,
	StoredCharge,
	StoredInterview,
} from "@xhire/db/node";
import { determineInterviewRest } from "@xhire/db/schemas";

import { countFollowUpsDue, countRemindersDue } from "@/interview/decide";
import {
	type ApplicationRunState,
	type ApplicationStageState,
	type AssessmentRunState,
	type InterviewRunState,
	MAX_REMINDERS,
} from "@/workflows/application/state";

/**
 * Rebuilds the workflow's Temporal state from what D1 holds, so any run can be terminated and the
 * next one picks up from where it was. Pure: the workflow reads D1 with an activity, and works this
 * out with its own clock, which replays the same.
 *
 * Each step writes its row before the next begins, so the rows say which step was under way. A step
 * interrupted is run again, and each is safe to:
 *
 *   holding a charge again       gives the one already held (Transactions.hold)
 *   ending or going dormant again changes nothing (Interviews.end, Interviews.markDormant)
 *   archiving again              overwrites the same keys
 *
 * What D1 cannot say costs little, and is accepted. An invitation email the terminated run had not
 * sent yet is never sent, a receipt it had sent goes again, and a repeated evaluation asks Clef again.
 *
 * Nothing here is about summaries: each is written in a workflow of its own, which the run starts once
 * the stage's results are in D1 and which outlives it (summary.ts). A step done again starts its summary
 * again, which one still being written ignores. A run terminated between the stage's last write and
 * that start leaves the stage without its summary, as D1 cannot tell a summary never started from one
 * that will never be written (a CV with no text, or one no answer kept every rule for).
 */

/** The charge holding the stage's price, pending or settled; null when it holds none. */
function findLiveCharge(charges: readonly StoredCharge[], stage: Stage): StoredCharge | null {
	const live = charges.find((charge) => charge.stage === stage && charge.status !== "cancelled");
	if (live === undefined) return null;
	return live;
}

/** The stage's charge while it is still to settle or cancel; null otherwise. */
function findPendingCharge(charges: readonly StoredCharge[], stage: Stage): StoredCharge | null {
	const live = findLiveCharge(charges, stage);
	if (live?.status !== "pending") return null;
	return live;
}

/**
 * Whether the stage was charged, and every charge for it was cancelled:
 *   cancelled              → true
 *   cancelled, pending     → false: held again since
 *   no charge              → false
 */
function hasOnlyCancelledCharges(charges: readonly StoredCharge[], stage: Stage): boolean {
	if (findLiveCharge(charges, stage) !== null) return false;
	return charges.some((charge) => charge.stage === stage);
}

/**
 * The interview from a row that is not completed, and its stage's charge still pending. A row not over is
 * looked at straight away, and the look works out the rest, whether or not they have joined and been
 * charged:
 *
 *   invited           → invited or started, a look due, the sends the clock says have gone
 *   dormant, pending  → cancelling: its charge is still to cancel
 *   dormant, none     → dormant
 */
function rebuildOpenInterview({
	interview,
	pending,
	now,
}: {
	/** The row. */
	interview: Exclude<StoredInterview, { status: "completed" }>;
	/** The stage's charge still pending; null when none is. */
	pending: StoredCharge | null;
	/** The workflow's clock, in ms since the epoch. */
	now: number;
}): InterviewRunState {
	if (interview.status === "dormant") {
		if (pending === null) return { status: "dormant", id: interview.id };
		return { status: "cancelling", id: interview.id };
	}
	return {
		status: interview.startedAt === null ? "invited" : "started",
		id: interview.id,
		reminderCount: countRemindersDue({ since: interview.invitedAt, now }),
		followUpCount:
			interview.leftAt === null ? 0 : countFollowUpsDue({ leftAt: interview.leftAt, now }),
		lookAt: now,
		due: true,
		again: false,
		unknownSince: null,
	};
}

/**
 * An interview from its row and its stage's charge still pending, screening or technical. The row is
 * written before the evaluation and the charge, so a row over with the charge still pending is one
 * interrupted on its way out, or one Clef failed for good on, which is asked again here. With none, the
 * report says where it rests, once its video is built, which one with none yet is first:
 *
 *   completed, pending                         → evaluating: asking Clef again
 *   completed, none, no video, evaluated, covered → rendering, then evaluated
 *   completed, none, evaluated, covered        → evaluated
 *   completed, none, evaluated, candidate-left → abandoned
 *   completed, none, not evaluated             → completed
 *
 * A technical interview an older build settled with no evaluation has no charge pending and no report,
 * so it rests at completed, as it did.
 */
function rebuildFromRow({
	dbState,
	stage,
	interview,
	now,
}: {
	/** What D1 holds. */
	dbState: ApplicationFullState;
	/** The interview's stage. */
	stage: "screening" | "technical";
	/** The row. */
	interview: StoredInterview;
	/** The workflow's clock, in ms since the epoch. */
	now: number;
}): InterviewRunState {
	const pending = findPendingCharge(dbState.charges, stage);
	if (interview.status !== "completed") return rebuildOpenInterview({ interview, pending, now });
	const ended = { id: interview.id, reason: interview.endReason };
	/** Evaluating again from now: a fresh run gets its full day of trying. */
	if (pending !== null) return { status: "evaluating", since: now, ...ended };
	const evaluated = stage === "screening" ? dbState.screeningEvaluated : dbState.technicalEvaluated;
	const rest = determineInterviewRest({ evaluated, reason: interview.endReason });

	/** A call with no video yet builds it before resting. */
	if (interview.video === null) return { status: "rendering", rest, ...ended };
	return { status: rest, ...ended };
}

/**
 * Whether the screening interview has begun: it has a row or a charge. Until then the candidate waits
 * at `analysis, analyzed` for the job to advance them. A run that had advanced them and stopped before
 * holding the charge looks the same: it waits again, and tells the job, which advances them again.
 */
function hasScreeningBegun(dbState: ApplicationFullState): boolean {
	const invited = dbState.screening !== null;
	const charged = dbState.charges.some((charge) => charge.stage === "screening");
	return invited || charged;
}

/**
 * The screening interview, once it has begun. With no row, a charge can only be an older build's, held
 * at the invitation:
 *
 *   a row                  → as the row says
 *   no row, pending        → inviting
 *   no row, all cancelled  → uninvited
 */
function rebuildScreeningInterview({
	dbState,
	now,
}: {
	/** What D1 holds. */
	dbState: ApplicationFullState;
	/** The workflow's clock, in ms since the epoch. */
	now: number;
}): InterviewRunState {
	const stage = "screening";
	if (dbState.screening !== null)
		return rebuildFromRow({ dbState, stage, interview: dbState.screening, now });
	if (hasOnlyCancelledCharges(dbState.charges, stage)) return { status: "uninvited" };
	return { status: "inviting" };
}

/**
 * The technical interview, which unlike the screening interview needs a decision to begin, so a
 * charge with no row says it began:
 *
 *   no row, no charge      → null: not moved on to it
 *   no row, pending        → inviting
 *   no row, all cancelled  → uninvited
 */
function rebuildTechnicalInterview({
	dbState,
	now,
}: {
	/** What D1 holds. */
	dbState: ApplicationFullState;
	/** The workflow's clock, in ms since the epoch. */
	now: number;
}): InterviewRunState | null {
	const stage = "technical";
	if (dbState.technical !== null)
		return rebuildFromRow({ dbState, stage, interview: dbState.technical, now });
	if (findLiveCharge(dbState.charges, stage) !== null) return { status: "inviting" };
	if (hasOnlyCancelledCharges(dbState.charges, stage)) return { status: "uninvited" };
	return null;
}

/**
 * The assessment, once it is assigned. Assigned and not submitted, it is invited, with the type of
 * reminder the opening says. Submitted, the evaluation and the charge say how far it went. A charge
 * means the job released it, after it was archived:
 *
 *   evaluated, pending      → evaluating: it is still to settle, asking Clef again
 *   evaluated, none         → evaluated
 *   not evaluated, pending  → evaluating
 *   not evaluated, none     → pulling: the receipt and the archive again, then waiting for the job
 */
function rebuildAssessment({
	dbState,
	submission,
	now,
}: {
	/** What D1 holds. */
	dbState: ApplicationFullState;
	/** The assessment's submission, assigned. */
	submission: AssessmentSubmission;
	/** The workflow's clock, in ms since the epoch. */
	now: number;
}): AssessmentRunState {
	if (submission.submittedAt === null) {
		const since = submission.openedAt === null ? submission.assignedAt : submission.openedAt;
		const dormant = submission.dormantAt !== null;
		return {
			status: "invited",
			type: submission.openedAt === null ? "start" : "submit",
			since,
			reminderCount: dormant ? MAX_REMINDERS : countRemindersDue({ since, now }),
			due: false,
			dormant,
		};
	}
	const pending = findPendingCharge(dbState.charges, "assessment");
	if (pending !== null) return { status: "evaluating", chargeId: pending.id };
	if (dbState.assessmentEvaluated) return { status: "evaluated" };
	return { status: "pulling" };
}

/**
 * The stage the application is at, the latest D1 has any sign of. A candidate is analyzed once
 * candidate analysis's charge is settled, the last thing it does (billing.ts); interrupted before
 * that, they are read again, holding the same charge:
 *
 *   candidate analysis not settled  → analysis, reading
 *   a technical interview begun     → technical
 *   an assessment assigned          → assessment
 *   no sign of the screening call   → analysis, analyzed; flagged if their score raised a flag
 *   otherwise                       → screening
 */
function rebuildStage({
	dbState,
	now,
}: {
	/** What D1 holds. */
	dbState: ApplicationFullState;
	/** The workflow's clock, in ms since the epoch. */
	now: number;
}): ApplicationStageState {
	const analysis = findLiveCharge(dbState.charges, "analysis");
	if (analysis?.status !== "settled") return { name: "analysis", status: "reading" };
	const technical = rebuildTechnicalInterview({ dbState, now });
	if (technical !== null) return { name: "technical", interview: technical };
	const submission = dbState.submission;
	if (submission !== null)
		return { name: "assessment", assessment: rebuildAssessment({ dbState, submission, now }) };
	if (!hasScreeningBegun(dbState))
		return { name: "analysis", status: dbState.flagged ? "flagged" : "analyzed" };
	return { name: "screening", interview: rebuildScreeningInterview({ dbState, now }) };
}

/** The state a fresh run picks up from. */
export function rebuildState({
	dbState,
	now,
}: {
	/** What D1 holds. */
	dbState: ApplicationFullState;
	/** The workflow's clock, in ms since the epoch. */
	now: number;
}): ApplicationRunState {
	return {
		applicationId: dbState.applicationId,
		jobId: dbState.jobId,
		stage: rebuildStage({ dbState, now }),
		lastReportedPhase: null,
	};
}
