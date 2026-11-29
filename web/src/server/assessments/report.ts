import "server-only";

import type { ApplicationId, AssessmentId, Locale, OrgId } from "@xhire/common";
import { summaryOf } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { getLocale } from "next-intl/server";

import type { AssessmentRecord } from "@/components/applicants/application/assessment";
import { toLocale } from "@/i18n/config";
import { readSummaries } from "@/server/analysis";

/** The application whose assessment is read, its organization, and its job's assessment. */
type Scope = { orgId: OrgId; applicationId: ApplicationId; assessmentId: AssessmentId | null };

/**
 * What the Assessment tab reads of an application the caller has checked belongs to the
 * organization, its summary in the recruiter's language, the request's; null with no submission,
 * or no assessment on its job.
 */
export async function loadAssessmentRecord(scope: Scope): Promise<AssessmentRecord | null> {
	return loadAssessmentRecordIn({ ...scope, locale: toLocale(await getLocale()) });
}

/**
 * What the Assessment tab reads, as loadAssessmentRecord reads it, its summary in `locale`: for the
 * MCP tools, whose clients tell no language through the request.
 */
export async function loadAssessmentRecordIn({
	orgId,
	applicationId,
	assessmentId,
	locale,
}: Scope & { locale: Locale }): Promise<AssessmentRecord | null> {
	if (assessmentId === null) return null;
	const [submission, evaluation, assessment, summaries] = await Promise.all([
		models.assessments.submissions.readSubmission(applicationId),
		models.assessments.evaluations.readEvaluation(applicationId),
		models.assessments.readOrgAssessment(orgId, assessmentId),
		readSummaries(applicationId),
	]);
	if (submission === null || assessment === null) return null;
	return {
		submission,
		report: evaluation === null ? null : evaluation.report,
		title: assessment.title,
		instructions: assessment.instructions,
		summary: summaryOf(summaries, "assessment", locale),
	};
}
