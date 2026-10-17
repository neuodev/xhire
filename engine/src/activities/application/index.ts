import { ApplicationFailure } from "@temporalio/activity";
import type { OrgId } from "@xhire/common";
import { models, skillLabel } from "@xhire/db/node";

import type { JobBrief } from "@/screening/job";

/** What screening reads of an application: the job it is to, and what the candidate gave us. */
export type Applicant = {
	applicationId: string;
	/** The organisation hiring, which what screening spends is charged to, and its job. */
	orgId: OrgId;
	jobId: string;
	brief: JobBrief;
	/** Their LinkedIn username, the slug of linkedin.com/in/<username>; null when they gave none. */
	linkedin: string | null;
	/** Their GitHub username, of github.com/<username>; null when they gave none. */
	github: string | null;
	/** The years of experience they told us; null when they did not say. */
	experienceYears: number | null;
	/** The key, in the bucket, of the CV they applied with: cvs/<user id>/<id>.pdf. */
	cv: string;
};

/**
 * Reads the application, its job, its candidate and its CV from D1. An unknown application, or
 * one whose job, candidate or CV is gone, fails without retry: reading again finds nothing
 * more. A CV the candidate has since removed from their list is still read: it is the one they
 * applied with.
 */
export async function loadApplication(applicationId: string): Promise<Applicant> {
	const application = await models.applications.byId(applicationId);
	if (application === null)
		throw ApplicationFailure.nonRetryable(`No application ${applicationId}`, "ApplicationNotFound");

	const [job, skills, candidate, cv] = await Promise.all([
		models.jobs.byId(application.jobId),
		models.jobs.skills(application.jobId),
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
		linkedin: candidate.linkedin,
		github: candidate.github,
		experienceYears: candidate.experienceYears,
		cv: cv.key,
	};
}
