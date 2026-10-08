import type { UserId } from "@xhire/common";
import { z } from "zod";

import { db } from "@/db";
import { type Application, ApplicationSchema } from "@/schemas/applications";

export class Applications {
	// The candidate's application to the job; null while they have not applied.
	async get(userId: UserId, jobId: string): Promise<Application | null> {
		const row = await db
			.selectFrom("applications")
			.selectAll()
			.where("userId", "=", userId)
			.where("jobId", "=", jobId)
			.executeTakeFirst();
		return row === undefined ? null : ApplicationSchema.parse(row);
	}

	// Applies the candidate to the job with a CV on their list. Only an open job takes
	// applications, and only with a CV of the candidate's own they have not removed: anything
	// else (a closed job, a draft, someone else's CV) applies nothing and gives null. Applying
	// again changes nothing and gives the application they already made, with the CV they first
	// sent.
	async apply({
		userId,
		jobId,
		cvId,
	}: {
		userId: UserId;
		jobId: string;
		cvId: string;
	}): Promise<Application | null> {
		await db
			.insertInto("applications")
			.columns(["id", "jobId", "userId", "cvId", "createdAt"])
			.expression(
				db
					.selectFrom("jobs")
					.innerJoin("cvs", (join) =>
						join
							.on("cvs.id", "=", z.uuid().parse(cvId))
							.on("cvs.userId", "=", userId)
							.on("cvs.removedAt", "is", null),
					)
					.select((eb) => [
						eb.val(crypto.randomUUID()).as("id"),
						"jobs.id as jobId",
						eb.val(userId).as("userId"),
						"cvs.id as cvId",
						eb.val(Date.now()).as("createdAt"),
					])
					.where("jobs.id", "=", z.uuid().parse(jobId))
					.where("jobs.status", "=", "open"),
			)
			.onConflict((conflict) => conflict.columns(["jobId", "userId"]).doNothing())
			.execute();
		return this.get(userId, jobId);
	}
}
