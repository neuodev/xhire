import "server-only";

import type { ApplicationId, AssessmentId, OrgId } from "@xhire/common";
import { models } from "@xhire/db/worker";
import { getLocale } from "next-intl/server";

import { summaryOf } from "@/applications/analysis";
import type { AssessmentRecord } from "@/components/applicants/application/assessment";
import { toLocale } from "@/i18n/config";
import { readSummaries } from "@/server/analysis";

/**
 * What the Assessment tab reads of an application the caller has checked belongs to the
 * organization, its summary in the recruiter's language; null with no submission, or no assessment
 * on its job.
 */
export async function loadAssessmentRecord({
	orgId,
	applicationId,
	assessmentId,
}: {
	orgId: OrgId;
	applicationId: ApplicationId;
	assessmentId: AssessmentId | null;
}): Promise<AssessmentRecord | null> {
	if (assessmentId === null) return null;
	const [submission, evaluation, assessment, summaries, locale] = await Promise.all([
		models.assessments.submissions.readSubmission(applicationId),
		models.assessments.evaluations.readEvaluation(applicationId),
		models.assessments.readOrgAssessment(orgId, assessmentId),
		readSummaries(applicationId),
		getLocale(),
	]);
	if (submission === null || assessment === null) return null;
	return {
		submission,
		report: evaluation === null ? null : evaluation.report,
		title: assessment.title,
		instructions: assessment.instructions,
		summary: summaryOf(summaries, "assessment", toLocale(locale)),
	};
}
