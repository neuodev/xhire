/**
 * How far an applicant got, worked out in SQL from D1 by the rules of the workflow's rebuildStage
 * (engine/src/workflows/application/rebuild.ts), so a job's applicants are paged, counted and
 * filtered by the same reading the list shows: their stage (stageOf), where they stand in it
 * (stateOf), and since when (sinceOf). Its fixed values are written into the SQL (sql.lit), not
 * bound, as D1 takes only 100 parameters a query and a page reads these more than once.
 */

import type { InterviewKind, Stage } from "@xhire/common";
import { type Expression, type ExpressionBuilder, sql } from "kysely";

import type { Tables } from "@/db";
import { byStage } from "@/schemas/budgets";
import type { ApplicantState } from "@/schemas/progress";

/** An expression on `applications`, in the query using it. */
export type OnApplication = ExpressionBuilder<Tables, "applications">;

/** A state, written into the SQL. */
function state(value: ApplicantState) {
	return sql.lit(value);
}

/** The application's charges for the stage, of any status. */
function chargesFor(eb: OnApplication, stage: Stage) {
	return eb
		.selectFrom("transactions")
		.whereRef("transactions.applicationId", "=", "applications.id")
		.where("transactions.kind", "=", sql.lit("charge"))
		.where("transactions.stage", "=", sql.lit(stage));
}

/** The application's interview of this kind. */
function interviewOf(eb: OnApplication, kind: InterviewKind) {
	return eb
		.selectFrom("interviews")
		.whereRef("interviews.applicationId", "=", "applications.id")
		.where("interviews.kind", "=", sql.lit(kind));
}

/** The application's assessment submission, once assigned. */
function submissionOf(eb: OnApplication) {
	return eb
		.selectFrom("assessmentSubmissions")
		.whereRef("assessmentSubmissions.applicationId", "=", "applications.id");
}

/** Whether the interview of this kind has begun: it has a row, or a charge for it. */
function hasBegun(eb: OnApplication, kind: InterviewKind) {
	return eb.or([
		eb.exists(interviewOf(eb, kind).select("interviews.id")),
		eb.exists(chargesFor(eb, kind).select("transactions.id")),
	]);
}

/** Whether the analysis flagged the application: its score holds a flag. */
export function isFlagged(eb: OnApplication) {
	return eb.exists(
		eb
			.selectFrom("stageScores")
			.select("stageScores.applicationId")
			.whereRef("stageScores.applicationId", "=", "applications.id")
			.where("stageScores.stage", "=", sql.lit("analysis"))
			.where((score) =>
				score(score.fn("json_array_length", ["stageScores.flags"]), ">", score.lit(0)),
			),
	);
}

/** Whether the application's assessment was evaluated. */
export function isEvaluated(eb: OnApplication) {
	return eb.exists(
		eb
			.selectFrom("assessmentEvaluations")
			.select("assessmentEvaluations.applicationId")
			.whereRef("assessmentEvaluations.applicationId", "=", "applications.id"),
	);
}

/**
 * The value `at` gives the stage the application is at, the latest D1 has a sign of, checked in
 * this order; `reading` is the analysis while its charge is not settled:
 *   analysis's charge not settled  → reading
 *   the technical interview begun  → technical
 *   an assessment assigned         → assessment
 *   the screening interview begun  → screening
 *   otherwise                      → analysis
 */
function atStage<T>(eb: OnApplication, at: Record<"reading" | Stage, Expression<T>>) {
	const settled = chargesFor(eb, "analysis").where("transactions.status", "=", sql.lit("settled"));
	return eb
		.case()
		.when(eb.not(eb.exists(settled.select("transactions.id"))))
		.then(at.reading)
		.when(hasBegun(eb, "technical"))
		.then(at.technical)
		.when(eb.exists(submissionOf(eb).select("assessmentSubmissions.applicationId")))
		.then(at.assessment)
		.when(hasBegun(eb, "screening"))
		.then(at.screening)
		.else(at.analysis)
		.end();
}

/** The stage the application is at (atStage). */
export function stageOf(eb: OnApplication) {
	return atStage(eb, {
		reading: sql.lit<Stage>("analysis"),
		...byStage((stage) => sql.lit(stage)),
	});
}

/**
 * Where the applicant stands in their stage, at `now` in ms:
 *   analysis    reading until its charge is settled, then analyzed, or flagged by its score
 *   screening   the screening interview's state (interviewStateOf)
 *   assessment  the submission's furthest step (assessmentStateOf)
 *   technical   the technical interview's state
 */
export function stateOf(eb: OnApplication, now: number) {
	return atStage(eb, {
		reading: state("reading"),
		analysis: eb.case().when(isFlagged(eb)).then(state("flagged")).else(state("analyzed")).end(),
		screening: interviewStateOf(eb, "screening", now),
		assessment: assessmentStateOf(eb),
		technical: interviewStateOf(eb, "technical", now),
	});
}

/**
 * The interview's state, at `now` in ms. Before its row, its charges tell:
 *   no row, a live charge         → inviting
 *   no row, none or all cancelled → uninvited: no plan could be written
 *   completed                     → completed
 *   marked dormant, or past expiresAt (expiresAt 900, now 900) → expired
 *   not joined yet                → invited, else started
 */
function interviewStateOf(eb: OnApplication, kind: InterviewKind, now: number) {
	const invited = interviewOf(eb, kind)
		.select((row) =>
			row
				.case()
				.when("interviews.status", "=", sql.lit("completed"))
				.then(state("completed"))
				.when(
					row.or([
						row("interviews.status", "=", sql.lit("dormant")),
						row("interviews.expiresAt", "<=", now),
					]),
				)
				.then(state("expired"))
				.when("interviews.startedAt", "is", null)
				.then(state("invited"))
				.else(state("started"))
				.end()
				.as("state"),
		)
		.$asScalar();
	const live = chargesFor(eb, kind).where("transactions.status", "!=", sql.lit("cancelled"));
	const before = eb
		.case()
		.when(eb.exists(live.select("transactions.id")))
		.then(state("inviting"))
		.else(state("uninvited"))
		.end();
	return eb.fn.coalesce(invited, before);
}

/** The assessment's furthest step. Dormant wins, as opening or submitting clears it. */
function assessmentStateOf(eb: OnApplication) {
	return submissionOf(eb)
		.select((row) =>
			row
				.case()
				.when("assessmentSubmissions.dormantAt", "is not", null)
				.then(state("dormant"))
				.when(isEvaluated(eb))
				.then(state("evaluated"))
				.when("assessmentSubmissions.submittedAt", "is not", null)
				.then(state("submitted"))
				.when("assessmentSubmissions.openedAt", "is not", null)
				.then(state("opened"))
				.else(state("assigned"))
				.end()
				.as("state"),
		)
		.$asScalar();
}

/**
 * When the applicant reached their stage, in ms: they applied, were assigned the assessment, or
 * were invited to the interview; null before the interview's invitation (inviting, uninvited).
 */
export function sinceOf(eb: OnApplication) {
	const applied = eb.ref("applications.createdAt");
	const invited = (kind: InterviewKind) =>
		interviewOf(eb, kind).select("interviews.invitedAt").$asScalar();
	return atStage<number | null>(eb, {
		reading: applied,
		analysis: applied,
		screening: invited("screening"),
		assessment: submissionOf(eb).select("assessmentSubmissions.assignedAt").$asScalar(),
		technical: invited("technical"),
	});
}
