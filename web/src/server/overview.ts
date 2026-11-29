import "server-only";

import type { ApplicationId, AssessmentId, InterviewKind, OrgId } from "@xhire/common";
import { type Overview, readOverview, reportOf } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { cache } from "react";

/**
 * An interview with its sections, notes, sessions, time talked, solutions and report
 * (models.interviews.readHeld); null before the invitation. Read once per request, as the overview
 * and the interview's own tab both show it.
 */
export const loadInterview = cache((applicationId: ApplicationId, kind: InterviewKind) =>
	models.interviews.readHeld({ applicationId, kind }),
);

/** The title of the job's assessment; null for a job without one. */
async function loadTitle(orgId: OrgId, id: AssessmentId | null): Promise<string | null> {
	if (id === null) return null;
	const assessment = await models.assessments.readOrgAssessment(orgId, id);
	if (assessment === null) return null;
	return assessment.title;
}

/**
 * The overview of an application the caller has checked belongs to the organization
 * (models.applications.viewForOrg): these reads go by its id alone.
 */
export async function loadOverview({
	orgId,
	applicationId,
	assessmentId,
}: {
	orgId: OrgId;
	applicationId: ApplicationId;
	assessmentId: AssessmentId | null;
}): Promise<Overview> {
	const [analyses, score, screening, technical, submission, evaluation, title] = await Promise.all([
		models.analyses.ofApplication(applicationId),
		models.scores.get(applicationId, "analysis"),
		loadInterview(applicationId, "screening"),
		loadInterview(applicationId, "technical"),
		models.assessments.submissions.readSubmission(applicationId),
		models.assessments.evaluations.readEvaluation(applicationId),
		loadTitle(orgId, assessmentId),
	]);

	return readOverview({
		analyses,
		score,
		screening,
		technical,
		submission,
		report: reportOf(evaluation),
		title,
	});
}
