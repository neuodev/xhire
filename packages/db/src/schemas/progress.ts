/**
 * How far an applicant got, from D1, by the rules of the workflow's rebuildStage
 * (engine/src/workflows/application/rebuild.ts): their stage is worked out in SQL, so a job's
 * applicants can be paged and counted by it (stageOf, models/applications.ts), and where they
 * stand in it here.
 */

import type { Stage } from "@xhire/common";
import { z } from "zod";

import { jsonColumn } from "@/columns";
import {
	type Applicant,
	ApplicationFullStateSchema,
	ApplicationSchema,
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

/**
 * An applicant's stage, their state in it, and since when they are at it, in ms; null while
 * they wait for an interview's invitation, which has no time yet.
 */
export type ApplicantProgress = { stage: Stage; state: ApplicantState; since: number | null };

/** A row of a job's applicants list. */
export type ListedApplicant = Applicant & { progress: ApplicantProgress };

/**
 * An interview as progress reads it; the rest of its row is dropped. Picked from
 * InterviewWithProgressSchema, as InterviewSchema's rules rule out a pick.
 */
const ProgressInterviewSchema = z.object(
	InterviewWithProgressSchema.pick({
		status: true,
		expiresAt: true,
		invitedAt: true,
		startedAt: true,
	}).shape,
);

/** The columns every stage's state is read from; the rest of the row is dropped. */
const ProgressBaseSchema = z.object({
	...ApplicationSchema.pick({ createdAt: true }).shape,
	...ApplicationFullStateSchema.pick({ charges: true, assessmentEvaluated: true, flagged: true })
		.shape,
	screening: jsonColumn(ProgressInterviewSchema).nullable(),
	technical: jsonColumn(ProgressInterviewSchema).nullable(),
});

/**
 * The columns progress is read from (selectFullStateColumns, and stageOf's `stage`): at the
 * assessment, its submission is there, as it is what put them at it.
 */
export const ProgressColumnsSchema = z.discriminatedUnion("stage", [
	ProgressBaseSchema.extend({ stage: z.enum(["analysis", "screening", "technical"]) }),
	ProgressBaseSchema.extend({
		stage: z.literal("assessment"),
		submission: ApplicationFullStateSchema.shape.submission.unwrap(),
	}),
]);

/** See ProgressColumnsSchema. */
export type ProgressColumns = z.infer<typeof ProgressColumnsSchema>;

/**
 * An interview's state, at its stage. Before its row, its charges tell:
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
}): ApplicantState {
	if (interview === null) {
		const held = charges.filter((charge) => charge.stage === stage);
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
 * Where the applicant stands in their stage, which D1 worked out (stageOf), at `now` in ms:
 *   analysis    reading until its charge is settled, then analyzed, or flagged by its score
 *   screening   the screening interview's state (interviewState)
 *   assessment  the submission's furthest step (assessmentState)
 *   technical   the technical interview's state
 */
export function applicantProgress(columns: ProgressColumns, now: number): ApplicantProgress {
	return { stage: columns.stage, state: stateIn(columns, now), since: sinceIn(columns) };
}

/**
 * When the applicant reached their stage, in ms: they applied, were assigned the assessment, or
 * were invited to the interview; null before the interview's invitation (inviting, uninvited).
 */
function sinceIn(columns: ProgressColumns): number | null {
	switch (columns.stage) {
		case "analysis":
			return columns.createdAt;
		case "assessment":
			return columns.submission.assignedAt;
		case "screening":
		case "technical": {
			const interview = columns[columns.stage];
			if (interview === null) return null;
			return interview.invitedAt;
		}
	}
}

/** See applicantProgress. */
function stateIn(columns: ProgressColumns, now: number): ApplicantState {
	const charges = columns.charges;
	switch (columns.stage) {
		case "analysis": {
			const settled = charges.some(
				(charge) => charge.stage === "analysis" && charge.status === "settled",
			);
			if (!settled) return "reading";
			return columns.flagged ? "flagged" : "analyzed";
		}
		case "assessment":
			return assessmentState(columns.submission, columns.assessmentEvaluated);
		case "screening":
		case "technical":
			return interviewState({
				stage: columns.stage,
				interview: columns[columns.stage],
				charges,
				now,
			});
	}
}
