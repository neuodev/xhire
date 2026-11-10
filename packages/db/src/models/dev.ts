import {
	type ApplicationId,
	ApplicationIdSchema,
	type InterviewKind,
	storage,
} from "@xhire/common";

import { sql } from "kysely";

import { batch, db } from "@/db";
import type { Summary } from "@/schemas/summaries";

/** What the technical interview's requests are for, after its plan. */
const TECHNICAL_TASKS = [
	"technical-interview",
	"technical-evaluation",
	"technical-summary",
] as const;

/** The summaries of the stages after candidate analysis. */
const SUBJECTS_AFTER_ANALYSIS = ["screening", "assessment", "technical"] as const;

/**
 * Development's destructive tools, kept apart from the models the product runs on, so nothing
 * else reaches them by mistake. Each takes an application back to the start of one of its stages,
 * and is named for it (rewindToCandidateAnalysis: when it was made; rewindPreScreeningPlan:
 * once analyzed; rewindToAssessment: once moved on to it; rewindPreTechnicalPlan: once the
 * assessment is evaluated; reopenTechnicalInterview: once invited to it, its plan kept;
 * rewindPreScreeningEvaluation and rewindPreTechnicalEvaluation: once that interview ended, before its
 * evaluation), deleting what happened since; its caller checks first that it runs in development
 * (web/src/server/inspect.ts, web/src/server/assessments/rewind.ts, web/src/server/technical/rewind.ts),
 * and does what D1 does not hold itself (the workflow's run, ended before and started again after, and
 * the bucket's files). Each also deletes the summaries of the stages it undoes, so they are written again.
 */
export class Dev {
	/**
	 * Deletes an application and everything held on it, in one atomic batch, as if the candidate never
	 * applied. Most of its rows go with it (ON DELETE CASCADE: analyses, scores, interviews, the assessment's
	 * submission and evaluation, application_sync). Two tables would outlive it with a null application
	 * (ON DELETE SET NULL), so they are deleted by hand first: a charge left behind stays spent.
	 *
	 *   model_usage   what its requests to models cost
	 *   transactions  its charges, settled, pending or cancelled: the credit is the organisation's again
	 *   applications  the application, and with it every row above
	 *
	 * The candidate and their CV stay: those are their profile's, not this application's.
	 */
	async deleteApplication(applicationId: ApplicationId): Promise<void> {
		const id = ApplicationIdSchema.parse(applicationId);
		await batch([
			db.deleteFrom("modelUsage").where("applicationId", "=", id),
			db.deleteFrom("transactions").where("applicationId", "=", id),
			db.deleteFrom("applications").where("id", "=", id),
		]);
	}

	/**
	 * Takes an application back to the moment the candidate applied, before its first stage,
	 * candidate analysis: every row the application workflow wrote for it is deleted, in one atomic
	 * batch, so a fresh run can do it all again from its first event. The application stays, and
	 * so do the candidate and their CV.
	 *
	 *   linkedin_profiles       what analysis scraped (its lists go with it)
	 *   analyses                the three reports
	 *   stage_scores            what they and the later stages scored
	 *   interviews              both kinds, screening and technical (their sections, questions,
	 *                           notes and code go with them)
	 *   assessment_submissions  the assessment's assignment and submission
	 *   assessment_evaluations  what evaluating the submission found
	 *   model_usage             what its requests to models cost
	 *   transactions            its charges, settled, pending or cancelled: the credit they took
	 *                           is the organisation's again
	 */
	async rewindToCandidateAnalysis(applicationId: ApplicationId): Promise<void> {
		const id = ApplicationIdSchema.parse(applicationId);
		await batch([
			db.deleteFrom("linkedinProfiles").where("applicationId", "=", id),
			db.deleteFrom("analyses").where("applicationId", "=", id),
			db.deleteFrom("summaries").where("applicationId", "=", id),
			db.deleteFrom("stageScores").where("applicationId", "=", id),
			db.deleteFrom("interviews").where("applicationId", "=", id),
			db.deleteFrom("assessmentSubmissions").where("applicationId", "=", id),
			db.deleteFrom("assessmentEvaluations").where("applicationId", "=", id),
			db.deleteFrom("modelUsage").where("applicationId", "=", id),
			db.deleteFrom("transactions").where("applicationId", "=", id),
		]);
	}

	/**
	 * Takes an application back to the moment it was analyzed, before the candidate was invited
	 * to the screening interview: every row written from the screening interview on is deleted, in
	 * one atomic batch, so a fresh run started at the screening interview invites them afresh. The
	 * stages after it (the assessment, the technical interview) go too, as they followed from it.
	 * What analysis wrote stays; its caller checks first that the application is analyzed
	 * (`isAnalysisDone`), as there is nothing to invite from otherwise.
	 *
	 *   interviews              both kinds, screening and technical (their sections, questions
	 *                           and notes go with them)
	 *   assessment_submissions  the assessment's assignment and submission
	 *   assessment_evaluations  what evaluating the submission found
	 *   stage_scores            every score but analysis's
	 *   model_usage             every request but analysis's (phase "analysis"): the
	 *                           interviews' plans, their calls' speech-to-text, Claude and voice,
	 *                           and the assessment's evaluation
	 *   transactions            every charge but analysis's: screening, assessment, technical; the
	 *                           credit they took is free again
	 */
	async rewindPreScreeningPlan(applicationId: ApplicationId): Promise<void> {
		const id = ApplicationIdSchema.parse(applicationId);
		await batch([
			deleteSummaries(id, SUBJECTS_AFTER_ANALYSIS),
			db.deleteFrom("interviews").where("applicationId", "=", id),
			db.deleteFrom("assessmentSubmissions").where("applicationId", "=", id),
			db.deleteFrom("assessmentEvaluations").where("applicationId", "=", id),
			db.deleteFrom("stageScores").where("applicationId", "=", id).where("stage", "!=", "analysis"),
			db.deleteFrom("modelUsage").where("applicationId", "=", id).where("phase", "!=", "analysis"),
			db
				.deleteFrom("transactions")
				.where("applicationId", "=", id)
				.where("stage", "!=", "analysis"),
		]);
	}

	/**
	 * Takes an application back to the moment it was invited to the screening interview, its plan
	 * written: the interview and its plan stay, and everything since the invitation is wiped, in
	 * one atomic batch, so a fresh run, reading all this, waits for the candidate to join, with no
	 * plan written again:
	 *
	 *   interviews              the screening interview invited again: invitedAt now, expiring
	 *                           as long after as it first did (7 days → 7 days from now), never
	 *                           started or ended; the technical interview deleted
	 *   interview_questions     the screening interview's, pending again: never started or ended,
	 *                           no recap and nothing heard
	 *   interview_notes         the screening interview's, deleted
	 *   assessment_submissions  deleted, as the assessment followed the interview
	 *   assessment_evaluations  deleted
	 *   stage_scores            every score but analysis's, deleted
	 *   model_usage             every request but analysis's and the screening interview's plan's:
	 *                           its calls', the technical interview's and the assessment's
	 *   transactions            the screening interview's charge held again (pending, unresolved);
	 *                           the assessment's and the technical interview's deleted, their
	 *                           credit free again
	 *
	 * What analysis wrote stays. Throws for an application with no screening interview, or none
	 * charged: there is no plan to keep, so the rewind before the plan (rewindPreScreeningPlan)
	 * is the one to use.
	 *   invited 1 → expires 1 + 7 days; reopened at now → expires now + 7 days
	 */
	async rewindPostScreeningInterviewInvitation({
		applicationId,
		now,
	}: {
		/** The application to take back. */
		applicationId: ApplicationId;
		/** The clock, in ms since the epoch. */
		now: number;
	}): Promise<void> {
		const id = ApplicationIdSchema.parse(applicationId);

		/** The interview to reopen, and its charge: both there, or nothing to reopen. */
		const [interview, charge] = await Promise.all([
			db
				.selectFrom("interviews")
				.select(["id", "invitedAt", "expiresAt"])
				.where("applicationId", "=", id)
				.where("kind", "=", "screening")
				.executeTakeFirst(),
			db
				.selectFrom("transactions")
				.select("id")
				.where("applicationId", "=", id)
				.where("stage", "=", "screening")
				.executeTakeFirst(),
		]);
		if (interview === undefined || charge === undefined)
			throw new Error("No screening interview to reopen: rewind to before its plan instead");
		/** As long an invitation as the first: 7 days from now, for one of 7 days. */
		const expiresAt = now + (interview.expiresAt - interview.invitedAt);
		await batch([
			deleteSummaries(id, SUBJECTS_AFTER_ANALYSIS),
			db.deleteFrom("interviews").where("applicationId", "=", id).where("kind", "=", "technical"),
			db.deleteFrom("interviewNotes").where("interviewId", "=", interview.id),
			db
				.updateTable("interviewQuestions")
				.set({ status: "pending", startedAt: null, endedAt: null, recap: null, heard: null })
				.where("sectionId", "in", (sections) =>
					sections
						.selectFrom("interviewSections")
						.select("id")
						.where("interviewId", "=", interview.id),
				),
			db
				.updateTable("interviews")
				.set({
					status: "invited",
					invitedAt: now,
					expiresAt,
					openedAt: null,
					joinedAt: null,
					rejoinedAt: null,
					startedAt: null,
					leftAt: null,
					endedAt: null,
					endReason: null,
					video: null,
				})
				.where("id", "=", interview.id),
			db.deleteFrom("interviewSessions").where("interviewId", "=", interview.id),
			db.deleteFrom("assessmentSubmissions").where("applicationId", "=", id),
			db.deleteFrom("assessmentEvaluations").where("applicationId", "=", id),
			db.deleteFrom("stageScores").where("applicationId", "=", id).where("stage", "!=", "analysis"),
			db
				.deleteFrom("modelUsage")
				.where("applicationId", "=", id)
				.where("phase", "!=", "analysis")
				.where((usage) =>
					usage.not(
						usage.and([
							usage("task", "=", "interview-plan"),
							usage(findPromptsFolder(id, "screening"), "=", 1),
						]),
					),
				),
			db
				.deleteFrom("transactions")
				.where("applicationId", "=", id)
				.where("stage", "in", ["assessment", "technical"]),
			db
				.updateTable("transactions")
				.set({ status: "pending", resolvedAt: null })
				.where("id", "=", charge.id),
		]);
	}

	/**
	 * Takes an application back to the moment its screening interview ended, before it was
	 * evaluated: the interview, its call and what it heard stay, and what evaluating it found, and
	 * every stage after it, go, in one atomic batch. A fresh run, reading the interview ended with
	 * its charge held, evaluates it again, so a change to the evaluation can be tried on the same
	 * call, with no call held again:
	 *
	 *   interviews              the screening one stays ended; the technical one deleted
	 *   interview_evaluations   the screening interview's, deleted
	 *   assessment_submissions  deleted, as the assessment followed the evaluation
	 *   assessment_evaluations  deleted
	 *   stage_scores            every score but analysis's, deleted
	 *   model_usage             the screening interview's evaluation, the assessment's and the
	 *                           technical interview's and its evaluation's, deleted; analysis's,
	 *                           the screening interview's plan's and its call's stay
	 *   transactions            the screening interview's charge held again (pending, unresolved);
	 *                           the assessment's and the technical interview's deleted, their
	 *                           credit free again
	 *
	 * Throws for an application whose screening interview has not ended, or was never charged:
	 * there is nothing to evaluate again.
	 */
	async rewindPreScreeningEvaluation(applicationId: ApplicationId): Promise<void> {
		const id = ApplicationIdSchema.parse(applicationId);

		/** The interview to evaluate again, and its charge: both there, or nothing to rewind. */
		const [interview, charge] = await Promise.all([
			db
				.selectFrom("interviews")
				.select(["id", "status"])
				.where("applicationId", "=", id)
				.where("kind", "=", "screening")
				.executeTakeFirst(),
			db
				.selectFrom("transactions")
				.select("id")
				.where("applicationId", "=", id)
				.where("stage", "=", "screening")
				.executeTakeFirst(),
		]);
		if (interview?.status !== "completed" || charge === undefined)
			throw new Error("No screening interview has ended to evaluate again");

		/** Everything its evaluation and the stages after it wrote, gone at once. */
		await batch([
			deleteSummaries(id, SUBJECTS_AFTER_ANALYSIS),
			db.deleteFrom("interviews").where("applicationId", "=", id).where("kind", "=", "technical"),
			db.deleteFrom("interviewEvaluations").where("interviewId", "=", interview.id),
			db.deleteFrom("assessmentSubmissions").where("applicationId", "=", id),
			db.deleteFrom("assessmentEvaluations").where("applicationId", "=", id),
			db.deleteFrom("stageScores").where("applicationId", "=", id).where("stage", "!=", "analysis"),
			db
				.deleteFrom("modelUsage")
				.where("applicationId", "=", id)
				.where((usage) =>
					usage.or([
						usage("task", "in", [
							"screening-evaluation",
							"screening-summary",
							"assessment",
							"assessment-summary",
							...TECHNICAL_TASKS,
						]),
						usage.and([
							usage("task", "=", "interview-plan"),
							usage(findPromptsFolder(id, "screening"), "!=", 1),
						]),
					]),
				),
			db
				.deleteFrom("transactions")
				.where("applicationId", "=", id)
				.where("stage", "in", ["assessment", "technical"]),
			db
				.updateTable("transactions")
				.set({ status: "pending", resolvedAt: null })
				.where("id", "=", charge.id),
		]);
	}

	/**
	 * Whether the application's analysis is done: its charge, candidate analysis, settled, which
	 * the workflow does once every report is saved. Held, cancelled or never made, it is not.
	 */
	async isAnalysisDone(applicationId: ApplicationId): Promise<boolean> {
		const charge = await db
			.selectFrom("transactions")
			.select("id")
			.where("applicationId", "=", ApplicationIdSchema.parse(applicationId))
			.where("stage", "=", "analysis")
			.where("status", "=", "settled")
			.executeTakeFirst();
		return charge !== undefined;
	}

	/**
	 * Takes an application back to the moment the candidate moved on to the assessment, deleting
	 * every row the assessment wrote in one atomic batch. The technical interview goes too, as it
	 * followed from it. Analysis and the screening interview stay.
	 *
	 *   interviews              the technical one (its code and solutions go with it)
	 *   assessment_submissions  the assignment, opening and submission
	 *   assessment_evaluations  what evaluating the submission found
	 *   stage_scores            its score, and the technical interview's
	 *   model_usage             what evaluating it cost (phase "assessment"), and the technical
	 *                           interview's calls and evaluation
	 *   transactions            the assessment's and the technical interview's charges, whose
	 *                           credit is free again
	 */
	async rewindToAssessment(applicationId: ApplicationId): Promise<void> {
		const id = ApplicationIdSchema.parse(applicationId);
		await batch([
			deleteSummaries(id, ["assessment", "technical"]),
			db.deleteFrom("interviews").where("applicationId", "=", id).where("kind", "=", "technical"),
			db.deleteFrom("assessmentSubmissions").where("applicationId", "=", id),
			db.deleteFrom("assessmentEvaluations").where("applicationId", "=", id),
			db
				.deleteFrom("stageScores")
				.where("applicationId", "=", id)
				.where("stage", "in", ["assessment", "technical"]),
			db
				.deleteFrom("modelUsage")
				.where("applicationId", "=", id)
				.where((usage) =>
					usage.or([usage("phase", "=", "assessment"), usage("task", "in", TECHNICAL_TASKS)]),
				),
			db
				.deleteFrom("transactions")
				.where("applicationId", "=", id)
				.where("stage", "in", ["assessment", "technical"]),
		]);
	}

	/**
	 * Takes an application back to the moment the candidate was invited to the technical interview,
	 * its plan already written, for as long as the first invitation was, from `now`, in one atomic
	 * batch: the same interview, so its sections and their questions stay, and nothing is asked of
	 * Sonnet again. What the calls wrote goes:
	 *
	 *   interviews             the technical one, just invited again: never opened, joined or ended,
	 *                          and no video
	 *   interview_questions    its questions, pending again: never started or ended, no recap and
	 *                          nothing heard
	 *   interview_notes        deleted
	 *   interview_sessions     deleted
	 *   interview_code         the candidate's code, deleted (the editor opens on the templates)
	 *   interview_solutions    deleted
	 *   interview_evaluations  deleted
	 *   stage_scores           the technical interview's, deleted
	 *   model_usage            its calls' requests and its evaluation's, deleted; its plan's stay
	 *   transactions           its charge held again (pending, unresolved)
	 *
	 * The stages before stay. Throws for an application with no technical interview, or none
	 * charged: there is no plan to keep, so rewindPreTechnicalPlan, writing one, is the one to
	 * use.
	 *   invited 1 → expires 1 + 7 days; reopened at now → expires now + 7 days
	 */
	async reopenTechnicalInterview({
		applicationId,
		now,
	}: {
		/** The application to take back. */
		applicationId: ApplicationId;
		/** The clock, in ms since the epoch. */
		now: number;
	}): Promise<void> {
		const id = ApplicationIdSchema.parse(applicationId);

		/** The interview to reopen, and its charge: both there, or nothing to reopen. */
		const [interview, charge] = await Promise.all([
			db
				.selectFrom("interviews")
				.select(["id", "invitedAt", "expiresAt"])
				.where("applicationId", "=", id)
				.where("kind", "=", "technical")
				.executeTakeFirst(),
			db
				.selectFrom("transactions")
				.select("id")
				.where("applicationId", "=", id)
				.where("stage", "=", "technical")
				.executeTakeFirst(),
		]);
		if (interview === undefined || charge === undefined)
			throw new Error("No technical interview to reopen: rewind to before its plan instead");
		/** As long an invitation as the first: 7 days from now, for one of 7 days. */
		const expiresAt = now + (interview.expiresAt - interview.invitedAt);
		await batch([
			deleteSummaries(id, ["technical"]),
			db.deleteFrom("interviewNotes").where("interviewId", "=", interview.id),
			db.deleteFrom("interviewSessions").where("interviewId", "=", interview.id),
			db.deleteFrom("interviewCode").where("interviewId", "=", interview.id),
			db.deleteFrom("interviewSolutions").where("interviewId", "=", interview.id),
			db.deleteFrom("interviewEvaluations").where("interviewId", "=", interview.id),
			db
				.updateTable("interviewQuestions")
				.set({ status: "pending", startedAt: null, endedAt: null, recap: null, heard: null })
				.where("sectionId", "in", (sections) =>
					sections
						.selectFrom("interviewSections")
						.select("id")
						.where("interviewId", "=", interview.id),
				),
			db
				.updateTable("interviews")
				.set({
					status: "invited",
					invitedAt: now,
					expiresAt,
					openedAt: null,
					joinedAt: null,
					rejoinedAt: null,
					startedAt: null,
					leftAt: null,
					endedAt: null,
					endReason: null,
					video: null,
				})
				.where("id", "=", interview.id),
			db.deleteFrom("stageScores").where("applicationId", "=", id).where("stage", "=", "technical"),
			db
				.deleteFrom("modelUsage")
				.where("applicationId", "=", id)
				.where("task", "in", TECHNICAL_TASKS),
			db
				.updateTable("transactions")
				.set({ status: "pending", resolvedAt: null })
				.where("id", "=", charge.id),
		]);
	}

	/**
	 * Takes an application back to the moment the technical interview's assessment review ended, just
	 * before its coding question, in one atomic batch: the review stays as it was held, and what the
	 * coding question wrote goes, so a call joined next opens on the coding question, with the minutes
	 * it had then. The review ended when its last question finished (findReviewEnd):
	 *
	 *   interview_questions    kept: every one done or skipped, with what was heard
	 *   interview_sessions     cut at the review's end: one opened after it deleted, one running past
	 *                          it seen last then, so the clock reads the time talked by then
	 *   interview_notes        those taken after the review's end, deleted
	 *   interview_code         the candidate's code, deleted (the editor opens on the templates)
	 *   interview_solutions    deleted
	 *   interview_evaluations  deleted
	 *   interviews             the technical one open again: invited, never left or ended, for as
	 *                          long as its first invitation was, from `now`; started as it was
	 *   stage_scores           the technical interview's, deleted
	 *   model_usage            its calls' requests after the review's end, and its evaluation's,
	 *                          deleted
	 *   transactions           its charge held again (pending, unresolved)
	 *
	 * Throws for an application with no technical interview, none charged, or one whose review has
	 * not ended: there is no coding question to go back to.
	 *   review's last question finished at 900, a session 0 to 1,500 → that session 0 to 900
	 */
	async rewindPreCodingQuestion({
		applicationId,
		now,
	}: {
		/** The application to take back. */
		applicationId: ApplicationId;
		/** The clock, in ms since the epoch. */
		now: number;
	}): Promise<void> {
		const id = ApplicationIdSchema.parse(applicationId);

		/** The interview, its charge, and its questions, which say when the review ended. */
		const [interview, charge] = await Promise.all([
			db
				.selectFrom("interviews")
				.select(["id", "invitedAt", "expiresAt"])
				.where("applicationId", "=", id)
				.where("kind", "=", "technical")
				.executeTakeFirst(),
			db
				.selectFrom("transactions")
				.select("id")
				.where("applicationId", "=", id)
				.where("stage", "=", "technical")
				.executeTakeFirst(),
		]);
		if (interview === undefined || charge === undefined)
			throw new Error("No technical interview to go back to: rewind to before its plan instead");
		const questions = await db
			.selectFrom("interviewQuestions")
			.innerJoin("interviewSections", "interviewSections.id", "interviewQuestions.sectionId")
			.select(["interviewQuestions.status", "interviewQuestions.endedAt"])
			.where("interviewSections.interviewId", "=", interview.id)
			.execute();
		const reviewEnd = findReviewEnd(questions);
		if (reviewEnd === null)
			throw new Error(
				"The assessment review has not ended: there is no coding question to go back to",
			);

		/** As long an invitation as the first: 7 days from now, for one of 7 days. */
		const expiresAt = now + (interview.expiresAt - interview.invitedAt);
		await batch([
			deleteSummaries(id, ["technical"]),
			db
				.deleteFrom("interviewSessions")
				.where("interviewId", "=", interview.id)
				.where("openedAt", ">", reviewEnd),
			db
				.updateTable("interviewSessions")
				.set({ seenAt: reviewEnd })
				.where("interviewId", "=", interview.id)
				.where("seenAt", ">", reviewEnd),
			db
				.deleteFrom("interviewNotes")
				.where("interviewId", "=", interview.id)
				.where("createdAt", ">", reviewEnd),
			db.deleteFrom("interviewCode").where("interviewId", "=", interview.id),
			db.deleteFrom("interviewSolutions").where("interviewId", "=", interview.id),
			db.deleteFrom("interviewEvaluations").where("interviewId", "=", interview.id),
			db
				.updateTable("interviews")
				.set({ status: "invited", expiresAt, leftAt: null, endedAt: null, endReason: null })
				.where("id", "=", interview.id),
			db.deleteFrom("stageScores").where("applicationId", "=", id).where("stage", "=", "technical"),
			db
				.deleteFrom("modelUsage")
				.where("applicationId", "=", id)
				.where((usage) =>
					usage.or([
						usage.and([
							usage("task", "=", "technical-interview"),
							usage("createdAt", ">", reviewEnd),
						]),
						usage("task", "in", ["technical-evaluation", "technical-summary"]),
					]),
				),
			db
				.updateTable("transactions")
				.set({ status: "pending", resolvedAt: null })
				.where("id", "=", charge.id),
		]);
	}

	/**
	 * Takes an application back to the moment its technical interview ended, before it was evaluated:
	 * the interview, its calls and what they wrote stay, and what evaluating it found goes, in one
	 * atomic batch. A fresh run, reading the interview ended with its charge held, evaluates it again,
	 * so a change to the evaluation can be tried on the same call, with no call held again:
	 *
	 *   interview_evaluations  the technical interview's, deleted
	 *   stage_scores           the technical interview's, deleted
	 *   model_usage            its evaluation's requests, deleted; its plan's and its calls' stay
	 *   transactions           its charge held again (pending, unresolved)
	 *
	 * Throws for an application whose technical interview has not ended, or was never charged: there
	 * is nothing to evaluate again.
	 */
	async rewindPreTechnicalEvaluation(applicationId: ApplicationId): Promise<void> {
		const id = ApplicationIdSchema.parse(applicationId);

		/** The interview to evaluate again, and its charge: both there, or nothing to rewind. */
		const [interview, charge] = await Promise.all([
			db
				.selectFrom("interviews")
				.select(["id", "status"])
				.where("applicationId", "=", id)
				.where("kind", "=", "technical")
				.executeTakeFirst(),
			db
				.selectFrom("transactions")
				.select("id")
				.where("applicationId", "=", id)
				.where("stage", "=", "technical")
				.executeTakeFirst(),
		]);
		if (interview?.status !== "completed" || charge === undefined)
			throw new Error("No technical interview has ended to evaluate again");

		/** Everything its evaluation wrote, gone at once. */
		await batch([
			deleteSummaries(id, ["technical"]),
			db.deleteFrom("interviewEvaluations").where("interviewId", "=", interview.id),
			db.deleteFrom("stageScores").where("applicationId", "=", id).where("stage", "=", "technical"),
			db
				.deleteFrom("modelUsage")
				.where("applicationId", "=", id)
				.where("task", "in", ["technical-evaluation", "technical-summary"]),
			db
				.updateTable("transactions")
				.set({ status: "pending", resolvedAt: null })
				.where("id", "=", charge.id),
		]);
	}

	/**
	 * Takes an application back to before the technical interview's plan: before its charge is held, its plan
	 * written and the candidate invited, so a fresh run does all three again, paying Sonnet for a new
	 * plan. Deleted in one atomic batch; the assessment and what evaluating it found stay. With no
	 * invitation yet, there is nothing but its charge to delete.
	 *
	 *   interviews    the technical one (its sections, questions, notes and evaluation go with it)
	 *   stage_scores  its score
	 *   model_usage   its plan's requests, by its prompts' folder in their keys, its calls' and its
	 *                 evaluation's
	 *   transactions  its charge; the credit it took is free again
	 */
	async rewindPreTechnicalPlan(applicationId: ApplicationId): Promise<void> {
		const id = ApplicationIdSchema.parse(applicationId);
		await batch([
			deleteSummaries(id, ["technical"]),
			db.deleteFrom("interviews").where("applicationId", "=", id).where("kind", "=", "technical"),
			db.deleteFrom("stageScores").where("applicationId", "=", id).where("stage", "=", "technical"),
			db
				.deleteFrom("modelUsage")
				.where("applicationId", "=", id)
				.where("task", "in", TECHNICAL_TASKS),
			db
				.deleteFrom("modelUsage")
				.where("applicationId", "=", id)
				.where("task", "=", "interview-plan")
				.where(findPromptsFolder(id, "technical"), "=", 1),
			db
				.deleteFrom("transactions")
				.where("applicationId", "=", id)
				.where("stage", "=", "technical"),
		]);
	}
}

/** The delete of these subjects' summaries of the application, for a batch to run. */
function deleteSummaries(applicationId: ApplicationId, subjects: readonly Summary["subject"][]) {
	return db
		.deleteFrom("summaries")
		.where("applicationId", "=", applicationId)
		.where("subject", "in", subjects);
}

/**
 * When the assessment review ended: the latest a question of its plan finished at, once every
 * question is done or skipped; null while one is not, or for an interview with no plan, which has no
 * review:
 *   done at 300, skipped at 900  → 900
 *   done at 300, one pending     → null
 *   no questions                 → null
 */
function findReviewEnd(
	questions: readonly { status: string; endedAt: number | null }[],
): number | null {
	const finished = questions.every(({ status }) => status === "done" || status === "skipped");
	const ends = questions.flatMap(({ endedAt }) => (endedAt === null ? [] : [endedAt]));
	if (!finished || ends.length === 0) return null;
	return Math.max(...ends);
}

/**
 * Where an interview's prompts folder (storage in @xhire/common) starts in a request's prompt key: 1 for a
 * key inside it, which tells one interview's plan requests from the other's; 0, or null with no prompt,
 * otherwise. `instr`, as D1 refuses a LIKE pattern as long as a folder's key:
 *   ("0b6f…", "technical"), applications/0b6f…/interviews/technical/prompts/plan.txt  → 1
 *   ("0b6f…", "technical"), applications/0b6f…/interviews/screening/prompts/plan.txt  → 0
 */
function findPromptsFolder(applicationId: ApplicationId, kind: InterviewKind) {
	const folder = storage.applications.interviews[kind].prompts.folder(applicationId);
	return sql<number | null>`instr(prompt, ${folder})`;
}
