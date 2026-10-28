import { type UserId, UserIdSchema } from "@xhire/common";
import { z } from "zod";

import { db } from "@/db";
import {
	type AssignedAssessment,
	AssignedAssessmentSchema,
	type Attempt,
	AttemptSchema,
	GITHUB_REPOSITORY,
} from "@/schemas/attempts";

/**
 * Candidates' attempts at their job's assessment. The engine invites them and marks them dormant,
 * each a step of the application workflow that Temporal may retry, so each is safe to run again.
 * The candidate opens it and submits it from their application's page.
 */
export class Attempts {
	/**
	 * Invites the candidate to their job's assessment, which every published job has. Inviting
	 * again, as a retry does, changes nothing and gives the first invitation.
	 */
	async invite({
		applicationId,
		invitedAt,
	}: {
		applicationId: string;
		invitedAt: number;
	}): Promise<Attempt> {
		// A conflict keeps the row as it is, and returns it.
		const row = await db
			.insertInto("attempts")
			.values({ applicationId: z.uuid().parse(applicationId), invitedAt })
			.onConflict((conflict) =>
				conflict
					.column("applicationId")
					.doUpdateSet((eb) => ({ invitedAt: eb.ref("attempts.invitedAt") })),
			)
			.returningAll()
			.executeTakeFirstOrThrow();
		return AttemptSchema.parse(row);
	}

	/** The application's attempt; null before the candidate is invited. */
	async get(applicationId: string): Promise<Attempt | null> {
		const row = await db
			.selectFrom("attempts")
			.selectAll()
			.where("applicationId", "=", z.uuid().parse(applicationId))
			.executeTakeFirst();
		if (row === undefined) return null;
		return AttemptSchema.parse(row);
	}

	/**
	 * The candidate's attempt at their application's assessment, with what they read of it. Null
	 * before they are invited, or for someone else's application.
	 */
	async ofCandidate({
		userId,
		applicationId,
	}: {
		userId: UserId;
		applicationId: string;
	}): Promise<{ attempt: Attempt; assessment: AssignedAssessment } | null> {
		const row = await db
			.selectFrom("attempts")
			.innerJoin("applications", "applications.id", "attempts.applicationId")
			.innerJoin("jobs", "jobs.id", "applications.jobId")
			.innerJoin("assessments", "assessments.id", "jobs.assessmentId")
			.selectAll("attempts")
			.select(["assessments.title", "assessments.instructions", "assessments.durationMinutes"])
			.where("attempts.applicationId", "=", z.uuid().parse(applicationId))
			.where("applications.userId", "=", UserIdSchema.parse(userId))
			.executeTakeFirst();
		if (row === undefined) return null;
		const { title, instructions, durationMinutes, ...attempt } = row;
		return {
			attempt: AttemptSchema.parse(attempt),
			assessment: AssignedAssessmentSchema.parse({ title, instructions, durationMinutes }),
		};
	}

	/**
	 * The candidate opened the assessment. Only the first time is kept, and it wakes a dormant
	 * attempt; opening it again changes nothing.
	 */
	async read({ applicationId, readAt }: { applicationId: string; readAt: number }): Promise<void> {
		await db
			.updateTable("attempts")
			.set({ readAt, dormantAt: null })
			.where("applicationId", "=", z.uuid().parse(applicationId))
			.where("readAt", "is", null)
			.execute();
	}

	/**
	 * Accepts the candidate's repository, once they have opened the assessment, and wakes a dormant
	 * attempt. False when it is not accepted: not opened, or already submitted, as an accepted
	 * submission is final.
	 */
	async submit({
		applicationId,
		repository,
		submittedAt,
	}: {
		applicationId: string;
		repository: string;
		submittedAt: number;
	}): Promise<boolean> {
		const accepted = await db
			.updateTable("attempts")
			.set({
				repository: z.string().regex(GITHUB_REPOSITORY).parse(repository),
				submittedAt,
				dormantAt: null,
			})
			.where("applicationId", "=", z.uuid().parse(applicationId))
			.where("readAt", "is not", null)
			.where("submittedAt", "is", null)
			.returning("applicationId")
			.executeTakeFirst();
		return accepted !== undefined;
	}

	/**
	 * The reminders on `line` gave up on the candidate: dormant. Marking it again keeps the first
	 * moment, and a submitted attempt never is, nor one opened since the reminders to start it.
	 */
	async markDormant({
		applicationId,
		dormantAt,
		line,
	}: {
		applicationId: string;
		dormantAt: number;
		/** The reminders that went unanswered: to start it, or to submit it. */
		line: "start" | "submit";
	}): Promise<void> {
		await db
			.updateTable("attempts")
			.set({ dormantAt })
			.where("applicationId", "=", z.uuid().parse(applicationId))
			.where("submittedAt", "is", null)
			.where("dormantAt", "is", null)
			.$if(line === "start", (query) => query.where("readAt", "is", null))
			.execute();
	}
}
