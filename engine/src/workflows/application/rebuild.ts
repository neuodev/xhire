import type { Stage } from "@xhire/common";
import type {
	ApplicationFullState,
	AssessmentSubmission,
	StoredCharge,
	StoredInterview,
} from "@xhire/db/node";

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
 * The interview from its row and its stage's charge still pending. The row is written before the
 * charge is resolved, so a row that is over with the charge still pending is one interrupted on its
 * way out. A row not over is looked at straight away, and the look works out the rest:
 *
 *   invited,   pending  → invited or started, a look due, the sends the clock says have gone
 *   completed, pending  → settling: its charge is still to settle
 *   completed, none     → completed
 *   dormant,   pending  → cancelling: its charge is still to cancel
 *   dormant,   none     → dormant
 *
 * An invited row with no charge is one no run follows, as development's
 * rewindPostTechnicalInterviewInvitation writes: null, so the run leaves it alone.
 */
function rebuildInterviewFromRow({
	interview,
	pending,
	now,
}: {
	/** The row. */
	interview: StoredInterview;
	/** The stage's charge still pending; null when none is. */
	pending: StoredCharge | null;
	/** The workflow's clock, in ms since the epoch. */
	now: number;
}): InterviewRunState | null {
	if (interview.status === "invited") {
		if (pending === null) return null;
		return {
			status: interview.startedAt === null ? "invited" : "started",
			id: interview.id,
			chargeId: pending.id,
			reminders: countRemindersDue({ since: interview.invitedAt, now }),
			followUps:
				interview.leftAt === null ? 0 : countFollowUpsDue({ leftAt: interview.leftAt, now }),
			lookAt: now,
			due: true,
			again: false,
			unknownSince: null,
		};
	}
	if (interview.status === "dormant") {
		if (pending === null) return { status: "dormant", id: interview.id };
		return { status: "cancelling", id: interview.id, chargeId: pending.id };
	}
	if (pending === null)
		return { status: "completed", id: interview.id, reason: interview.endReason };
	return {
		status: "settling",
		id: interview.id,
		chargeId: pending.id,
		reason: interview.endReason,
	};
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
 * The screening interview, once it has begun. With no row, every charge cancelled means no plan could
 * be written. Otherwise the candidate is still to be invited, which holding the charge again carries
 * on with:
 *
 *   no row, pending        → inviting, with the charge already held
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
	if (dbState.screening !== null) {
		const pending = findPendingCharge(dbState.charges, stage);
		const interview = rebuildInterviewFromRow({ interview: dbState.screening, pending, now });
		if (interview !== null) return interview;
	}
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
		return rebuildInterviewFromRow({
			interview: dbState.technical,
			pending: findPendingCharge(dbState.charges, stage),
			now,
		});
	if (findLiveCharge(dbState.charges, stage) !== null) return { status: "inviting" };
	if (hasOnlyCancelledCharges(dbState.charges, stage)) return { status: "uninvited" };
	return null;
}

/**
 * The assessment, once it is assigned. Assigned and not submitted, it is invited, with the type of
 * reminder the opening says. Submitted, the evaluation and the charge say how far it went:
 *
 *   evaluated, pending      → evaluating: it is still to settle, asking Clef again
 *   evaluated, none         → evaluated
 *   not evaluated, pending  → archiving: archiving again overwrites the same keys
 *   not evaluated, none     → holding: the receipt and the charge, a failed evaluation tried again
 */
function rebuildAssessment({
	dbState,
	submission,
	now,
}: {
	dbState: ApplicationFullState;
	submission: AssessmentSubmission;
	now: number;
}): AssessmentRunState {
	if (submission.submittedAt === null) {
		const since = submission.openedAt === null ? submission.assignedAt : submission.openedAt;
		const dormant = submission.dormantAt !== null;
		return {
			status: "invited",
			type: submission.openedAt === null ? "start" : "submit",
			since,
			reminders: dormant ? MAX_REMINDERS : countRemindersDue({ since, now }),
			due: false,
			dormant,
		};
	}
	const pending = findPendingCharge(dbState.charges, "assessment");
	if (dbState.evaluated) {
		if (pending === null) return { status: "evaluated" };
		return { status: "evaluating", chargeId: pending.id };
	}
	if (pending === null) return { status: "holding" };
	return { status: "archiving", chargeId: pending.id };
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
	dbState: ApplicationFullState;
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
	dbState: ApplicationFullState;
	now: number;
}): ApplicationRunState {
	return {
		applicationId: dbState.applicationId,
		jobId: dbState.jobId,
		stage: rebuildStage({ dbState, now }),
		reported: null,
	};
}
