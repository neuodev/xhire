import { z } from "zod";

import { batch, db } from "@/db";

/**
 * Development's destructive tools, kept apart from the models the product runs on, so nothing
 * else reaches them by mistake. Each takes an application back to the start of one of its stages,
 * and is named for it (rewindToCandidateAnalysis: when it was made; rewindToScreeningInterview:
 * once screened; rewindToAssessment: once moved on to it), deleting what happened since; its
 * caller checks first that it runs in development (web/src/server/inspect.ts,
 * web/src/server/assessments/rewind.ts), and does what D1 does not hold itself (the workflow's
 * run, ended before and started again after, and the bucket's files).
 */
export class Dev {
	/**
	 * Takes an application back to the moment the candidate applied, before its first stage,
	 * candidate analysis: every row the application workflow wrote for it is deleted, in one atomic
	 * batch, so a fresh run can do it all again from its first event. The application stays, and
	 * so do the candidate and their CV.
	 *
	 *   linkedin_profiles       what screening scraped (its lists go with it)
	 *   screenings              the three reports
	 *   interviews              both kinds, screening and technical (their sections, questions
	 *                           and notes go with them)
	 *   assessment_submissions  the assessment's assignment and submission
	 *   assessment_evaluations  what evaluating the submission found
	 *   model_usage             what its requests to models cost
	 *   transactions            its charges, settled, pending or cancelled: the credit they took
	 *                           is the organisation's again
	 */
	async rewindToCandidateAnalysis(applicationId: string): Promise<void> {
		const id = z.uuid().parse(applicationId);
		await batch([
			db.deleteFrom("linkedinProfiles").where("applicationId", "=", id),
			db.deleteFrom("screenings").where("applicationId", "=", id),
			db.deleteFrom("interviews").where("applicationId", "=", id),
			db.deleteFrom("assessmentSubmissions").where("applicationId", "=", id),
			db.deleteFrom("assessmentEvaluations").where("applicationId", "=", id),
			db.deleteFrom("modelUsage").where("applicationId", "=", id),
			db.deleteFrom("transactions").where("applicationId", "=", id),
		]);
	}

	/**
	 * Takes an application back to the moment it was screened, before the candidate was invited
	 * to the screening interview: every row written from the screening interview on is deleted, in
	 * one atomic batch, so a fresh run started at the screening interview invites them afresh. The
	 * stages after it (the assessment, the technical interview) go too, as they followed from it.
	 * What screening wrote stays; its caller checks first that the application is screened
	 * (`screened`), as there is nothing to invite from otherwise.
	 *
	 *   interviews              both kinds, screening and technical (their sections, questions
	 *                           and notes go with them)
	 *   assessment_submissions  the assessment's assignment and submission
	 *   assessment_evaluations  what evaluating the submission found
	 *   model_usage             every request but screening's (phase "screening"): the
	 *                           interviews' plans and the assessment's evaluation
	 *   transactions            every charge but candidate analysis's: screening-interview,
	 *                           assessment, technical-interview; the credit they took is free again
	 */
	async rewindToScreeningInterview(applicationId: string): Promise<void> {
		const id = z.uuid().parse(applicationId);
		await batch([
			db.deleteFrom("interviews").where("applicationId", "=", id),
			db.deleteFrom("assessmentSubmissions").where("applicationId", "=", id),
			db.deleteFrom("assessmentEvaluations").where("applicationId", "=", id),
			db.deleteFrom("modelUsage").where("applicationId", "=", id).where("phase", "!=", "screening"),
			db
				.deleteFrom("transactions")
				.where("applicationId", "=", id)
				.where("stage", "!=", "candidate-analysis"),
		]);
	}

	/**
	 * Whether the application's screening is done: its charge, candidate analysis, settled, which
	 * the workflow does once every report is saved. Held, cancelled or never made, it is not.
	 */
	async screened(applicationId: string): Promise<boolean> {
		const charge = await db
			.selectFrom("transactions")
			.select("id")
			.where("applicationId", "=", z.uuid().parse(applicationId))
			.where("stage", "=", "candidate-analysis")
			.where("status", "=", "settled")
			.executeTakeFirst();
		return charge !== undefined;
	}

	/**
	 * Takes an application back to the moment the candidate moved on to the assessment, deleting
	 * every row the assessment wrote in one atomic batch. Screening and the interview stay.
	 *
	 *   assessment_submissions  the assignment, opening and submission
	 *   assessment_evaluations  what evaluating the submission found
	 *   model_usage             what evaluating it cost (phase "assessment")
	 *   transactions            its charge (stage "assessment"), whose credit is free again
	 */
	async rewindToAssessment(applicationId: string): Promise<void> {
		const id = z.uuid().parse(applicationId);
		await batch([
			db.deleteFrom("assessmentSubmissions").where("applicationId", "=", id),
			db.deleteFrom("assessmentEvaluations").where("applicationId", "=", id),
			db.deleteFrom("modelUsage").where("applicationId", "=", id).where("phase", "=", "assessment"),
			db
				.deleteFrom("transactions")
				.where("applicationId", "=", id)
				.where("stage", "=", "assessment"),
		]);
	}
}
