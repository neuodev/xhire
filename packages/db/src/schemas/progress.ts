/**
 * How far an applicant got, worked out from D1 by the rules of the workflow's rebuildStage
 * (engine/src/workflows/application/rebuild.ts).
 */

import type { Stage } from "@xhire/common";
import { z } from "zod";

import { jsonColumn } from "@/columns";
import {
	type Applicant,
	ApplicationFullStateSchema,
	type StoredCharge,
} from "@/schemas/applications";
import type { AssessmentSubmission } from "@/schemas/assessments";
import { InterviewWithProgressSchema, interviewStanding } from "@/schemas/interviews";

/** Where an applicant stands within their stage. */
export type ApplicantState =
	| "reading"
	| "analyzed"
	| "flagged"
	| "inviting"
	| "uninvited"
	| "invited"
	| "started"
	| "completed"
	| "expired"
	| "assigned"
	| "opened"
	| "submitted"
	| "evaluated"
	| "dormant";

/** An applicant's stage, and their state in it. */
export type ApplicantProgress = { stage: Stage; state: ApplicantState };

/** A row of a job's applicants list. */
export type ListedApplicant = Applicant & { progress: ApplicantProgress };

/**
 * An interview as progress reads it; the rest of its row is dropped. Picked from
 * InterviewWithProgressSchema, as InterviewSchema's rules rule out a pick.
 */
const ProgressInterviewSchema = z.object(
	InterviewWithProgressSchema.pick({ status: true, expiresAt: true, startedAt: true }).shape,
);

/** The columns progress is read from (selectFullStateColumns); the rest of the row is dropped. */
export const ProgressColumnsSchema = z.object({
	...ApplicationFullStateSchema.pick({
		charges: true,
		submission: true,
		assessmentEvaluated: true,
		flagged: true,
	}).shape,
	screening: jsonColumn(ProgressInterviewSchema).nullable(),
	technical: jsonColumn(ProgressInterviewSchema).nullable(),
});

/** See ProgressColumnsSchema. */
export type ProgressColumns = z.infer<typeof ProgressColumnsSchema>;

/**
 * An interview's state; null before it began. Before its row, its charges tell:
 *   no row, no charge        → null
 *   no row, all cancelled    → uninvited: no plan could be written
 *   no row, a live charge    → inviting
 *   dormant, or past expiry  → expired
 */
function interviewState({
	stage,
	interview,
	charges,
	now,
}: {
	stage: Stage;
	interview: ProgressColumns["screening"];
	charges: readonly StoredCharge[];
	now: number;
}): ApplicantState | null {
	if (interview === null) {
		const held = charges.filter((charge) => charge.stage === stage);
		if (held.length === 0) return null;
		return held.every((charge) => charge.status === "cancelled") ? "uninvited" : "inviting";
	}
	const standing = interviewStanding(interview, now);
	if (standing === "completed") return "completed";
	if (standing === "dormant") return "expired";
	return interview.startedAt === null ? "invited" : "started";
}

/** The assessment's furthest step. Dormant wins, as opening or submitting clears it. */
function assessmentState(submission: AssessmentSubmission, evaluated: boolean): ApplicantState {
	if (submission.dormantAt !== null) return "dormant";
	if (evaluated) return "evaluated";
	if (submission.submittedAt !== null) return "submitted";
	if (submission.openedAt !== null) return "opened";
	return "assigned";
}

/**
 * The latest stage D1 has a sign of, at `now` in ms:
 *   analysis's charge not settled  → analysis, reading
 *   a technical interview begun    → technical
 *   an assessment assigned         → assessment
 *   a screening interview begun    → screening
 *   otherwise                      → analysis, analyzed or flagged
 */
export function applicantProgress(columns: ProgressColumns, now: number): ApplicantProgress {
	const charges = columns.charges;
	const analyzed = charges.some(
		(charge) => charge.stage === "analysis" && charge.status === "settled",
	);
	if (!analyzed) return { stage: "analysis", state: "reading" };

	const technical = interviewState({
		stage: "technical",
		interview: columns.technical,
		charges,
		now,
	});
	if (technical !== null) return { stage: "technical", state: technical };

	if (columns.submission !== null)
		return {
			stage: "assessment",
			state: assessmentState(columns.submission, columns.assessmentEvaluated),
		};

	const screening = interviewState({
		stage: "screening",
		interview: columns.screening,
		charges,
		now,
	});
	if (screening !== null) return { stage: "screening", state: screening };

	return { stage: "analysis", state: columns.flagged ? "flagged" : "analyzed" };
}
