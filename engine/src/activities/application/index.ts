import { ApplicationFailure } from "@temporalio/activity";
import type { ApplicationId, JobId, OrgId } from "@xhire/common";
import type { ApplicantStanding, ApplicationFullState } from "@xhire/db/node";
import { models, skillLabel } from "@xhire/db/node";

import type { JobBrief } from "@/shared/job";

/** What analysis reads of an application: the job it is to, and what the candidate gave us. */
export type Applicant = {
	applicationId: ApplicationId;
	/** The organisation hiring, which what analysis spends is charged to, and its job. */
	orgId: OrgId;
	jobId: JobId;
	brief: JobBrief;
	/** Their LinkedIn username, the slug of linkedin.com/in/<username>; null when they gave none. */
	linkedinUsername: string | null;
	/** Their GitHub username, of github.com/<username>; null when they gave none. */
	githubUsername: string | null;
	/** The years of experience they told us; null when they did not say. */
	experienceYears: number | null;
	/** The key, in the bucket, of the CV they applied with: cvs/<user id>/<id>.pdf. */
	cvKey: string;
};

/**
 * Reads the application, its job, its candidate and its CV from D1. An unknown application, or
 * one whose job, candidate or CV is gone, fails without retry: reading again finds nothing
 * more. A CV the candidate has since removed from their list is still read: it is the one they
 * applied with.
 */
export async function loadApplication(applicationId: ApplicationId): Promise<Applicant> {
	const application = await models.applications.byId(applicationId);
	if (application === null)
		throw ApplicationFailure.nonRetryable(`No application ${applicationId}`, "ApplicationNotFound");

	const [job, skills, candidate, cv] = await Promise.all([
		models.jobs.readJob(application.jobId),
		models.jobs.readSkills(application.jobId),
		models.candidates.get(application.userId),
		models.cvs.stored(application.userId, application.cvId),
	]);
	if (job === null || candidate === null || cv === null)
		throw ApplicationFailure.nonRetryable(
			`Application ${applicationId} has lost its job, its candidate or its CV`,
			"ApplicationIncomplete",
		);

	return {
		applicationId,
		orgId: job.orgId,
		jobId: job.id,
		brief: {
			role: job.role,
			description: job.description,
			seniority: job.seniority,
			skills: skills.map((skill) => skillLabel(skill, "en")),
		},
		linkedinUsername: candidate.linkedin,
		githubUsername: candidate.github,
		experienceYears: candidate.experienceYears,
		cvKey: cv.key,
	};
}

/** Saves where the application stands, for its job's applicants list. */
export async function saveProgress(
	applicationId: ApplicationId,
	standing: ApplicantStanding,
): Promise<void> {
	await models.applications.saveProgress(applicationId, standing);
}

/**
 * Reads what a run started with no state handed on needs to rebuild its Temporal state from D1
 * (workflows/application/rebuild.ts). An unknown application fails without retry: there is nothing
 * for the run to do, and reading again finds nothing more.
 */
export async function readApplicationDbState(
	applicationId: ApplicationId,
): Promise<ApplicationFullState> {
	const dbState = await models.applications.getFullState(applicationId);
	if (dbState === null)
		throw ApplicationFailure.nonRetryable(`No application ${applicationId}`, "ApplicationNotFound");
	return dbState;
}
