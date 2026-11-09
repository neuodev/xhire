import "server-only";

import type { ApplicationId, AssessmentId, OrgId } from "@xhire/common";
import { models } from "@xhire/db/worker";

import type { AssessmentRecord } from "@/components/applicants/application/assessment";

/**
 * What the Assessment tab reads of an application the caller has checked belongs to the
 * organization; null with no submission, or no assessment on its job.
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
	const [submission, evaluation, assessment] = await Promise.all([
		models.assessments.submissions.readSubmission(applicationId),
		models.assessments.evaluations.readEvaluation(applicationId),
		models.assessments.readOrgAssessment(orgId, assessmentId),
	]);
	if (submission === null || assessment === null) return null;
	return {
		submission,
		report: evaluation === null ? null : evaluation.report,
		title: assessment.title,
		instructions: assessment.instructions,
	};
}
