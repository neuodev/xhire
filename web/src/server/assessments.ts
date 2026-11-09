"use server";

import { type AssessmentId, AssessmentIdSchema, JobIdSchema, type OrgId } from "@xhire/common";
import {
	type Assessment,
	type AssessmentPatch,
	type AssessmentSummary,
	type JobDetails,
	models,
	SUGGESTIONS,
} from "@xhire/db/worker";
import { notFound } from "next/navigation";

import { requireRecruiter } from "@/auth/recruiter";
import { parseId, withJob } from "@/server/scope";

/**
 * The assessment server actions: the library a recruiter chooses from, one assessment as its tab
 * shows it, a draft's as our agent left it, and choosing, editing and restoring a draft's. Each
 * is a public endpoint, so each re-checks the recruiter and stays within their organization, as
 * in server/jobs.ts.
 */

/** What a job can choose from, and the ids of those that fit it best. */
export type Library = { assessments: AssessmentSummary[]; suggested: AssessmentId[] };

/** The assessment; not found for none. */
function found(assessment: Assessment | null): Assessment {
	if (assessment === null) notFound();
	return assessment;
}

/**
 * Everything the organization can choose from, its own first, and those that fit the job best.
 * A new job's page, which has no job yet (null), gets no suggestions.
 */
export async function getLibrary(jobId: string | null): Promise<Library> {
	const { orgId } = await requireRecruiter();
	const id = jobId === null ? null : parseId(JobIdSchema, jobId);
	const [assessments, job] = await Promise.all([
		models.assessments.listLibrary(orgId),
		id === null ? null : models.jobs.readOrgJobDetails(orgId, id),
	]);
	if (id !== null && job === null) notFound();
	return { assessments, suggested: await suggestedFor(orgId, job) };
}

/** The ids of the SUGGESTIONS assessments that fit the job best, best first; none without a job. */
async function suggestedFor(orgId: OrgId, job: JobDetails | null): Promise<AssessmentId[]> {
	if (job === null) return [];
	const page = await models.assessments.listSuggested({
		orgId,
		job,
		limit: SUGGESTIONS,
		after: null,
	});
	return page.items.map(({ id }) => id);
}

/** One of the organization's assessments or a curated one, whole. */
export async function getAssessment(id: string): Promise<Assessment> {
	const { orgId } = await requireRecruiter();
	return found(await models.assessments.readOrgAssessment(orgId, parseId(AssessmentIdSchema, id)));
}

/** The draft's assessment as it now stands, our agent's changes included; null while it has none. */
export async function getDraftAssessment(jobId: string): Promise<Assessment | null> {
	const { orgId, jobId: id } = await withJob(jobId);
	const job = await models.jobs.readOrgJob(orgId, id);
	if (job === null) notFound();
	if (job.assessmentId === null) return null;
	return models.assessments.readOrgAssessment(orgId, job.assessmentId);
}

/** Sets the draft's assessment and returns it as chosen. */
export async function chooseAssessment(jobId: string, assessmentId: string): Promise<Assessment> {
	const scope = await withJob(jobId);
	const id = parseId(AssessmentIdSchema, assessmentId);
	const job = await models.jobs.update(scope.orgId, scope.jobId, { assessmentId: id });
	if (job === null) notFound();
	return found(await models.assessments.readOrgAssessment(scope.orgId, id));
}

/**
 * Edits the draft's assessment, as the recruiter: a curated one, or one another job uses,
 * becomes the company's own copy, which the draft then uses.
 */
export async function editAssessment(jobId: string, patch: AssessmentPatch): Promise<Assessment> {
	const { orgId, userId, jobId: id } = await withJob(jobId);
	return found(await models.assessments.edit({ orgId, jobId: id, createdBy: userId, patch }));
}

/** Points the draft back at the curated assessment its company's copy was made from. */
export async function restoreAssessment(jobId: string): Promise<Assessment> {
	const scope = await withJob(jobId);
	return found(await models.assessments.restoreCurated(scope));
}
