/**
 * Candidates' submissions for their job's assessment, one per application:
 * models.assessments.submissions. The engine assigns them and marks them dormant, each a step of
 * the application workflow that Temporal may retry, so each is safe to run again. The candidate
 * opens it and submits it from their application's page.
 */

import { type ApplicationId, ApplicationIdSchema, type UserId, UserIdSchema } from "@xhire/common";
import { z } from "zod";

import { db } from "@/db";
import {
	type AssessmentSubmission,
	AssessmentSubmissionSchema,
	type AssignedAssessment,
	AssignedAssessmentSchema,
	GITHUB_REPOSITORY,
	type Grading,
	GradingSchema,
} from "@/schemas/assessments";

/** Candidates' submissions for their job's assessment, held by Assessments. */
export class Submissions {
	/**
	 * Assigns the job's assessment, which every published job has, to the application. Assigning
	 * again, as a retry does, changes nothing and gives the first assignment.
	 */
	async assign({
		applicationId,
		assignedAt,
	}: {
		applicationId: ApplicationId;
		assignedAt: number;
	}): Promise<AssessmentSubmission> {
		// A conflict keeps the row as it is, and returns it.
		const row = await db
			.insertInto("assessmentSubmissions")
			.values({ applicationId: ApplicationIdSchema.parse(applicationId), assignedAt })
			.onConflict((conflict) =>
				conflict
					.column("applicationId")
					.doUpdateSet((eb) => ({ assignedAt: eb.ref("assessmentSubmissions.assignedAt") })),
			)
			.returningAll()
			.executeTakeFirstOrThrow();
		return AssessmentSubmissionSchema.parse(row);
	}

	/** The application's submission; null before the assessment is assigned. */
	async readSubmission(applicationId: ApplicationId): Promise<AssessmentSubmission | null> {
		const row = await db
			.selectFrom("assessmentSubmissions")
			.selectAll()
			.where("applicationId", "=", ApplicationIdSchema.parse(applicationId))
			.executeTakeFirst();
		if (row === undefined) return null;
		return AssessmentSubmissionSchema.parse(row);
	}

	/**
	 * The candidate's submission for their application's assessment, with what they read of it. Null
	 * before it is assigned, or for someone else's application.
	 */
	async readCandidateSubmission({
		userId,
		applicationId,
	}: {
		userId: UserId;
		applicationId: ApplicationId;
	}): Promise<{ submission: AssessmentSubmission; assessment: AssignedAssessment } | null> {
		const row = await db
			.selectFrom("assessmentSubmissions")
			.innerJoin("applications", "applications.id", "assessmentSubmissions.applicationId")
			.innerJoin("jobs", "jobs.id", "applications.jobId")
			.innerJoin("assessments", "assessments.id", "jobs.assessmentId")
			.selectAll("assessmentSubmissions")
			.select(["assessments.title", "assessments.instructions", "assessments.durationMinutes"])
			.where("assessmentSubmissions.applicationId", "=", ApplicationIdSchema.parse(applicationId))
			.where("applications.userId", "=", UserIdSchema.parse(userId))
			.executeTakeFirst();
		if (row === undefined) return null;
		const { title, instructions, durationMinutes, ...submission } = row;
		return {
			submission: AssessmentSubmissionSchema.parse(submission),
			assessment: AssignedAssessmentSchema.parse({ title, instructions, durationMinutes }),
		};
	}

	/** What the application's submission is graded against; null before the assessment is assigned. */
	async readGrading(applicationId: ApplicationId): Promise<Grading | null> {
		const row = await db
			.selectFrom("assessmentSubmissions")
			.innerJoin("applications", "applications.id", "assessmentSubmissions.applicationId")
			.innerJoin("jobs", "jobs.id", "applications.jobId")
			.innerJoin("assessments", "assessments.id", "jobs.assessmentId")
			.select(["assessments.instructions", "assessments.rubric"])
			.where("assessmentSubmissions.applicationId", "=", ApplicationIdSchema.parse(applicationId))
			.executeTakeFirst();
		if (row === undefined) return null;
		return GradingSchema.parse(row);
	}

	/**
	 * The candidate opened the assessment. Only the first time is kept, and it wakes a dormant
	 * submission; opening it again changes nothing.
	 */
	async open({
		applicationId,
		openedAt,
	}: {
		applicationId: ApplicationId;
		openedAt: number;
	}): Promise<void> {
		await db
			.updateTable("assessmentSubmissions")
			.set({ openedAt, dormantAt: null })
			.where("applicationId", "=", ApplicationIdSchema.parse(applicationId))
			.where("openedAt", "is", null)
			.execute();
	}

	/**
	 * Accepts the candidate's repository, once they have opened the assessment, and wakes a dormant
	 * submission. False when it is not accepted: not opened, or already submitted, as an accepted
	 * submission is final.
	 */
	async submit({
		applicationId,
		repositoryUrl,
		submittedAt,
	}: {
		applicationId: ApplicationId;
		repositoryUrl: string;
		submittedAt: number;
	}): Promise<boolean> {
		const accepted = await db
			.updateTable("assessmentSubmissions")
			.set({
				repositoryUrl: z.string().regex(GITHUB_REPOSITORY).parse(repositoryUrl),
				submittedAt,
				dormantAt: null,
			})
			.where("applicationId", "=", ApplicationIdSchema.parse(applicationId))
			.where("openedAt", "is not", null)
			.where("submittedAt", "is", null)
			.returning("applicationId")
			.executeTakeFirst();
		return accepted !== undefined;
	}

	/**
	 * The reminders of this type gave up on the candidate: dormant. Marking it again keeps the first
	 * moment, and a submitted one never is, nor one opened since the reminders to start it.
	 */
	async markDormant({
		applicationId,
		dormantAt,
		type,
	}: {
		applicationId: ApplicationId;
		dormantAt: number;
		/** The reminders that went unanswered: to start it, or to submit it. */
		type: "start" | "submit";
	}): Promise<void> {
		await db
			.updateTable("assessmentSubmissions")
			.set({ dormantAt })
			.where("applicationId", "=", ApplicationIdSchema.parse(applicationId))
			.where("submittedAt", "is", null)
			.where("dormantAt", "is", null)
			.$if(type === "start", (query) => query.where("openedAt", "is", null))
			.execute();
	}
}
