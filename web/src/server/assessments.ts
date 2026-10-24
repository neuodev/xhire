"use server";

import {
	type Assessment,
	type AssessmentPatch,
	type AssessmentSummary,
	models,
	suggest,
} from "@xhire/db/worker";
import { notFound } from "next/navigation";
import { z } from "zod";

import { requireRecruiter } from "@/auth/recruiter";

/**
 * The assessment server actions: the library a recruiter chooses from, one assessment as its tab
 * shows it, a draft's as our agent left it, and choosing, editing and restoring a draft's. Each
 * is a public endpoint, so each re-checks the recruiter and stays within their organization, as
 * in server/jobs.ts.
 */

/** What a job can choose from, and the ids of those that fit it best. */
export type Library = { assessments: AssessmentSummary[]; suggested: string[] };

/** The recruiter, and the job id they sent, checked to be a uuid. */
async function withJob(jobId: string) {
	const { orgId, userId } = await requireRecruiter();
	const id = z.uuid().safeParse(jobId);
	if (!id.success) notFound();
	return { orgId, userId, jobId: id.data };
}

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
	const id = z.uuid().nullable().safeParse(jobId);
	if (!id.success) notFound();
	const [assessments, job] = await Promise.all([
		models.assessments.library(orgId),
		id.data === null ? null : models.jobs.details(orgId, id.data),
	]);
	if (id.data !== null && job === null) notFound();
	return { assessments, suggested: job === null ? [] : suggest(assessments, job) };
}

/** One of the organization's assessments or a curated one, whole. */
export async function getAssessment(id: string): Promise<Assessment> {
	const { orgId } = await requireRecruiter();
	const parsed = z.uuid().safeParse(id);
	if (!parsed.success) notFound();
	return found(await models.assessments.get(orgId, parsed.data));
}

/** The draft's assessment as it now stands, our agent's changes included; null while it has none. */
export async function getDraftAssessment(jobId: string): Promise<Assessment | null> {
	const { orgId, jobId: id } = await withJob(jobId);
	const job = await models.jobs.get(orgId, id);
	if (job === null) notFound();
	if (job.assessmentId === null) return null;
	return models.assessments.get(orgId, job.assessmentId);
}

/** Sets the draft's assessment and returns it as chosen. */
export async function chooseAssessment(jobId: string, assessmentId: string): Promise<Assessment> {
	const scope = await withJob(jobId);
	const id = z.uuid().safeParse(assessmentId);
	if (!id.success) notFound();
	const job = await models.jobs.update(scope.orgId, scope.jobId, { assessmentId: id.data });
	if (job === null) notFound();
	return found(await models.assessments.get(scope.orgId, id.data));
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
	return found(await models.assessments.restore(scope));
}
