import {
	type ApplicationId,
	ApplicationIdSchema,
	type InterviewId,
	InterviewIdSchema,
	newInterviewId,
} from "@xhire/common";

import { batch, db } from "@/db";
import { InterviewSchema } from "@/schemas/interviews";

/** How long an invitation stays open, in ms, as the engine's (INVITATION_MS): 7 × 86,400,000. */
const INVITATION_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Development's destructive tools, kept apart from the models the product runs on, so nothing
 * else reaches them by mistake. Each takes an application back to the start of one of its stages,
 * and is named for it (rewindToCandidateAnalysis: when it was made; rewindPreScreeningInterview:
 * once analyzed; rewindToAssessment: once moved on to it; rewindPreTechnicalInterview: once the
 * assessment is evaluated; rewindPostTechnicalInterviewInvitation: once invited to it, with no plan;
 * reopenTechnicalInterview: once invited to it, its plan kept), deleting what
 * happened since; its caller checks first that it runs in development (web/src/server/inspect.ts,
 * web/src/server/assessments/rewind.ts, web/src/server/technical/rewind.ts), and does what D1 does
 * not hold itself (the workflow's run, ended before and started again after, and the bucket's files).
 */
export class Dev {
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
	async rewindPreScreeningInterview(applicationId: ApplicationId): Promise<void> {
		const id = ApplicationIdSchema.parse(applicationId);
		await batch([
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
	 * charged: there is no plan to keep, so the rewind before the plan (rewindPreScreeningInterview)
	 * is the one to use.
	 *   invited 1 → expires 1 + 7 days; reopened at now → expires now + 7 days
	 */
	async rewindPostScreeningInterviewInvitation({
		applicationId,
		now,
	}: {
		applicationId: ApplicationId;
		now: number;
	}): Promise<void> {
		const id = ApplicationIdSchema.parse(applicationId);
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
							usage("prompt", "like", `%/${interview.id}/%`),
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
	 *   interviews              the technical one (its code and snapshots go with it)
	 *   assessment_submissions  the assignment, opening and submission
	 *   assessment_evaluations  what evaluating the submission found
	 *   stage_scores            its score
	 *   model_usage             what evaluating it cost (phase "assessment")
	 *   transactions            the assessment's and the technical interview's charges, whose
	 *                           credit is free again
	 */
	async rewindToAssessment(applicationId: ApplicationId): Promise<void> {
		const id = ApplicationIdSchema.parse(applicationId);
		await batch([
			db.deleteFrom("interviews").where("applicationId", "=", id).where("kind", "=", "technical"),
			db.deleteFrom("assessmentSubmissions").where("applicationId", "=", id),
			db.deleteFrom("assessmentEvaluations").where("applicationId", "=", id),
			db
				.deleteFrom("stageScores")
				.where("applicationId", "=", id)
				.where("stage", "=", "assessment"),
			db.deleteFrom("modelUsage").where("applicationId", "=", id).where("phase", "=", "assessment"),
			db
				.deleteFrom("transactions")
				.where("applicationId", "=", id)
				.where("stage", "in", ["assessment", "technical"]),
		]);
	}

	/**
	 * Takes an application back to just after the candidate was invited to the technical interview,
	 * inviting them afresh, open for a week from now, in one atomic batch. It writes the invitation
	 * itself, with no plan, sections or charge, so the editor and the call can be tried without paying
	 * Sonnet, and works before any invitation too. The stages before stay. No workflow run knows of
	 * this interview: rewindPreTechnicalInterview is the one that runs the stage for real.
	 *
	 *   interviews  the technical one (its code and snapshots go with it), then a new invitation
	 */
	async rewindPostTechnicalInterviewInvitation(applicationId: ApplicationId): Promise<void> {
		const id = ApplicationIdSchema.parse(applicationId);
		const interviewId = newInterviewId();
		const invitedAt = Date.now();
		const interview = InterviewSchema.parse({
			id: interviewId,
			applicationId: id,
			kind: "technical",
			status: "invited",
			plan: `interviews/${id}/${interviewId}/plan.json`,
			invitedAt,
			expiresAt: invitedAt + INVITATION_MS,
			openedAt: null,
			joinedAt: null,
			rejoinedAt: null,
			startedAt: null,
			leftAt: null,
			endedAt: null,
			endReason: null,
		});
		await batch([
			db.deleteFrom("interviews").where("applicationId", "=", id).where("kind", "=", "technical"),
			db.insertInto("interviews").values(interview),
		]);
	}

	/**
	 * Takes an application back to the moment the candidate was invited to the technical interview,
	 * its plan already written, for as long as the first invitation was, from `now`, in one atomic
	 * batch: the same interview, so its sections and their questions stay, and nothing is asked of
	 * Sonnet again. What the calls wrote goes:
	 *
	 *   interviews             the technical one, just invited again: never opened, joined or ended
	 *   interview_questions    its questions, pending again: never started or ended, no recap and
	 *                          nothing heard
	 *   interview_notes        deleted
	 *   interview_sessions     deleted
	 *   interview_code         the candidate's code, deleted (the editor opens on the templates)
	 *   interview_snapshots    deleted
	 *   interview_evaluations  deleted
	 *   stage_scores           the technical interview's, deleted
	 *   model_usage            its calls' requests, deleted; its plan's stay
	 *   transactions           its charge held again (pending, unresolved)
	 *
	 * The stages before stay. Throws for an application with no technical interview, or none
	 * charged: there is no plan to keep, so rewindPostTechnicalInterviewInvitation, with no plan, or
	 * rewindPreTechnicalInterview, writing one, is the one to use.
	 *   invited 1 → expires 1 + 7 days; reopened at now → expires now + 7 days
	 */
	async reopenTechnicalInterview({
		applicationId,
		now,
	}: {
		applicationId: ApplicationId;
		now: number;
	}): Promise<void> {
		const id = ApplicationIdSchema.parse(applicationId);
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
			db.deleteFrom("interviewNotes").where("interviewId", "=", interview.id),
			db.deleteFrom("interviewSessions").where("interviewId", "=", interview.id),
			db.deleteFrom("interviewCode").where("interviewId", "=", interview.id),
			db.deleteFrom("interviewSnapshots").where("interviewId", "=", interview.id),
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
				})
				.where("id", "=", interview.id),
			db.deleteFrom("stageScores").where("applicationId", "=", id).where("stage", "=", "technical"),
			db
				.deleteFrom("modelUsage")
				.where("applicationId", "=", id)
				.where("task", "=", "technical-interview"),
			db
				.updateTable("transactions")
				.set({ status: "pending", resolvedAt: null })
				.where("id", "=", charge.id),
		]);
	}

	/**
	 * Takes an application back to before the technical interview: before its charge is held, its plan
	 * written and the candidate invited, so a fresh run does all three again, paying Sonnet for a new
	 * plan. Deleted in one atomic batch; the assessment and what evaluating it found stay. With no
	 * invitation yet, there is nothing but its charge to delete.
	 *
	 *   interviews    the technical one (its sections, questions and notes go with it)
	 *   model_usage   its plan's requests, by the interview's id in their prompts, and its calls'
	 *   transactions  its charge; the credit it took is free again
	 */
	async rewindPreTechnicalInterview(applicationId: ApplicationId): Promise<void> {
		const id = ApplicationIdSchema.parse(applicationId);
		const interview = await db
			.selectFrom("interviews")
			.select("id")
			.where("applicationId", "=", id)
			.where("kind", "=", "technical")
			.executeTakeFirst();
		await batch([
			db.deleteFrom("interviews").where("applicationId", "=", id).where("kind", "=", "technical"),
			db
				.deleteFrom("modelUsage")
				.where("applicationId", "=", id)
				.where("task", "=", "technical-interview"),
			...deletePlanUsage(id, readInterviewId(interview)),
			db
				.deleteFrom("transactions")
				.where("applicationId", "=", id)
				.where("stage", "=", "technical"),
		]);
	}
}

/** The id of a row read from the interviews table; undefined for no row. */
function readInterviewId(interview: { id: string } | undefined): InterviewId | undefined {
	if (interview === undefined) return undefined;
	return InterviewIdSchema.parse(interview.id);
}

/** Deletes what writing this interview's plan cost, by its id in the prompts; none for no interview. */
function deletePlanUsage(applicationId: ApplicationId, interviewId: InterviewId | undefined) {
	if (interviewId === undefined) return [];
	return [
		db
			.deleteFrom("modelUsage")
			.where("applicationId", "=", applicationId)
			.where("task", "=", "interview-plan")
			.where("prompt", "like", `%/${interviewId}/%`),
	];
}
