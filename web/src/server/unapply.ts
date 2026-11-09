/**
 * Development only: the command palette's "Delete the application" (components/dev/unapply.tsx), which
 * leaves things as if the candidate never applied. A server action is an endpoint anyone can call, so it
 * refuses outside `next dev`, and acts only on an application to the recruiter's own organization's job,
 * or the candidate's own application (requireDevApplication).
 */
"use server";

import { storage } from "@xhire/common";
import { models } from "@xhire/db/worker";

import { deleteAll } from "@/server/bucket";
import { type DevTarget, requireDevApplication } from "@/server/scope";
import { workflows } from "@/server/workflows";

/** Why a deleted application had its run ended, as Temporal's history shows it. */
const DELETE_APPLICATION_REASON = "Deleted in development, as if the candidate never applied";

/**
 * Deletes the application and everything held on it, and gives the job's code, for the caller to go back
 * to its page, where the candidate can apply again:
 *
 *   1. its open run is ended, so nothing writes, or reports to the job, while the rest is deleted;
 *   2. every row on it is deleted from D1, its charges too, so the credit is free again
 *      (models.dev.deleteApplication);
 *   3. its folder in the bucket is deleted, with every file kept for it;
 *   4. the job's workflow is told last, so the round it runs sees the credit free, and forgets it.
 *
 * The candidate and their CV stay.
 */
export async function deleteApplication(target: DevTarget): Promise<string> {
	/** The application, refused unless this user may act on it, with the job it is to. */
	const application = await requireDevApplication(target);
	/** The job, whose code the caller goes back to its page by. */
	const job = await models.jobs.readJob(application.jobId);
	if (job === null) throw new Error("The application's job should exist");
	/** Steps 1 to 4, in that order: the run ended before anything it could write is deleted. */
	await workflows().application.terminate(application.applicationId, DELETE_APPLICATION_REASON);
	await models.dev.deleteApplication(application.applicationId);
	await deleteAll([storage.applications.folder(application.applicationId)]);
	await workflows().job.signal(application.jobId, "application-deleted", {
		applicationId: application.applicationId,
	});
	return job.code;
}
