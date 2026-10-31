import { z } from "zod";

import { batch, db } from "@/db";
import { InterviewSchema } from "@/schemas/interviews";

/** How long an invitation stays open, in ms, as the engine's (INVITATION_MS): 7 × 86,400,000. */
const INVITATION_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * A screening interview reopened (Dev.rewindPostScreeningInterviewInvitation): the interview, its charge held
 * again, and when its invitation now runs out, in ms since the epoch.
 */
export type Reopened = { interviewId: string; chargeId: string; expiresAt: number };

/**
 * Development's destructive tools, kept apart from the models the product runs on, so nothing
 * else reaches them by mistake. Each takes an application back to the start of one of its stages,
 * and is named for it (rewindToCandidateAnalysis: when it was made; rewindPreScreeningInterview:
 * once screened; rewindToAssessment: once moved on to it; rewindToTechnicalInterview: once invited
 * to it), deleting what happened since; its caller checks first that it runs in development
 * (web/src/server/inspect.ts, web/src/server/assessments/rewind.ts,
 * web/src/server/technical/rewind.ts), and does what D1 does not hold itself (the workflow's run,
 * ended before and started again after, and the bucket's files).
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
	 *   interviews              both kinds, screening and technical (their sections, questions,
	 *                           notes and code go with them)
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
	 *                           interviews' plans, their calls' speech-to-text, Claude and voice,
	 *                           and the assessment's evaluation
	 *   transactions            every charge but candidate analysis's: screening-interview,
	 *                           assessment, technical-interview; the credit they took is free again
	 */
	async rewindPreScreeningInterview(applicationId: string): Promise<void> {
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
	 * Takes an application back to the moment it was invited to the screening interview, its plan
	 * written: the interview and its plan stay, and everything since the invitation is wiped, in
	 * one atomic batch, so a fresh run started invited to it (the workflow's interview-reopened)
	 * waits for the candidate to join, with no plan written again:
	 *
	 *   interviews              the screening interview invited again: invitedAt now, expiring
	 *                           as long after as it first did (7 days → 7 days from now), never
	 *                           started or ended; the technical interview deleted
	 *   interview_questions     the screening interview's, pending again: never started or ended,
	 *                           no recap and nothing heard
	 *   interview_notes         the screening interview's, deleted
	 *   assessment_submissions  deleted, as the assessment followed the interview
	 *   assessment_evaluations  deleted
	 *   model_usage             every request but screening's and the screening interview's plan's:
	 *                           its calls', the technical interview's and the assessment's
	 *   transactions            the screening interview's charge held again (pending, unresolved);
	 *                           the assessment's and the technical interview's deleted, their
	 *                           credit free again
	 *
	 * What screening wrote stays. Gives what the fresh run is started with: the interview, its
	 * charge, and when the invitation now runs out. Throws for an application with no screening
	 * interview, or none charged: there is no plan to keep, so the rewind before the plan
	 * (rewindPreScreeningInterview) is the one to use.
	 *   invited 1 → expires 1 + 7 days; reopened at now → { expiresAt: now + 7 days }
	 */
	async rewindPostScreeningInterviewInvitation({
		applicationId,
		now,
	}: {
		applicationId: string;
		now: number;
	}): Promise<Reopened> {
		const id = z.uuid().parse(applicationId);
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
				.where("stage", "=", "screening-interview")
				.executeTakeFirst(),
		]);
		if (interview === undefined || charge === undefined)
			throw new Error("No screening interview to reopen: rewind to before its plan instead");
		/** As long an invitation as the first: 7 days from now, for one of 7 days. */
		const expiresAt = now + (interview.expiresAt - interview.invitedAt);
		await batch([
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
					startedAt: null,
					endedAt: null,
					endReason: null,
				})
				.where("id", "=", interview.id),
			db.deleteFrom("assessmentSubmissions").where("applicationId", "=", id),
			db.deleteFrom("assessmentEvaluations").where("applicationId", "=", id),
			db
				.deleteFrom("modelUsage")
				.where("applicationId", "=", id)
				.where("phase", "!=", "screening")
				.where((usage) =>
					usage.not(
						usage.and([
							usage("task", "=", "interview-plan"),
							usage("prompt", "like", `%/${interview.id}/%`),
						]),
					),
				),
			db
				.deleteFrom("transactions")
				.where("applicationId", "=", id)
				.where("stage", "in", ["assessment", "technical-interview"]),
			db
				.updateTable("transactions")
				.set({ status: "pending", resolvedAt: null })
				.where("id", "=", charge.id),
		]);
		return { interviewId: interview.id, chargeId: charge.id, expiresAt };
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
	 * every row the assessment wrote in one atomic batch. The technical interview goes too, as it
	 * followed from it. Screening and the screening interview stay.
	 *
	 *   interviews              the technical one (its code and snapshots go with it)
	 *   assessment_submissions  the assignment, opening and submission
	 *   assessment_evaluations  what evaluating the submission found
	 *   model_usage             what evaluating it cost (phase "assessment")
	 *   transactions            the assessment's and the technical interview's charges, whose
	 *                           credit is free again
	 */
	async rewindToAssessment(applicationId: string): Promise<void> {
		const id = z.uuid().parse(applicationId);
		await batch([
			db.deleteFrom("interviews").where("applicationId", "=", id).where("kind", "=", "technical"),
			db.deleteFrom("assessmentSubmissions").where("applicationId", "=", id),
			db.deleteFrom("assessmentEvaluations").where("applicationId", "=", id),
			db.deleteFrom("modelUsage").where("applicationId", "=", id).where("phase", "=", "assessment"),
			db
				.deleteFrom("transactions")
				.where("applicationId", "=", id)
				.where("stage", "in", ["assessment", "technical-interview"]),
		]);
	}

	/**
	 * Takes an application back to the moment the candidate was invited to the technical interview,
	 * inviting them afresh, open for a week from now, in one atomic batch. The engine has no
	 * technical stage yet, so this writes the invitation itself, with no plan, sections or charge,
	 * and works before any invitation too, as nothing else invites to it. The stages before stay.
	 *
	 *   interviews  the technical one (its code and snapshots go with it), then a new invitation
	 */
	async rewindToTechnicalInterview(applicationId: string): Promise<void> {
		const id = z.uuid().parse(applicationId);
		const interviewId = crypto.randomUUID();
		const invitedAt = Date.now();
		const interview = InterviewSchema.parse({
			id: interviewId,
			applicationId: id,
			kind: "technical",
			status: "invited",
			plan: `interviews/${id}/${interviewId}/plan.json`,
			invitedAt,
			expiresAt: invitedAt + INVITATION_MS,
			startedAt: null,
			endedAt: null,
			endReason: null,
		});
		await batch([
			db.deleteFrom("interviews").where("applicationId", "=", id).where("kind", "=", "technical"),
			db.insertInto("interviews").values(interview),
		]);
	}
}
