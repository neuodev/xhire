import "server-only";

import type { ApplicationId, AssessmentId, InterviewKind, OrgId } from "@xhire/common";
import type { AssessmentEvaluation } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { cache } from "react";

import { type Overview, readOverview, type StageRecords } from "@/applications/overview";

/**
 * An interview with its sections, notes, sessions, time talked, solutions and report; null before the
 * invitation. Read once per request, as the overview and the interview's own tab both show it.
 */
export const loadInterview = cache(async (applicationId: ApplicationId, kind: InterviewKind) => {
	const interview = await models.interviews.readByKind({ applicationId, kind });
	if (interview === null) return null;
	const [sections, notes, sessions, talkedMs, solutions, evaluation] = await Promise.all([
		models.interviews.readSections(interview.id),
		models.interviews.readNotes(interview.id),
		models.interviews.readSessions(interview.id),
		models.interviews.readTalkedMs(interview.id),
		models.interviews.readSolutions(interview.id),
		models.interviews.readEvaluation(interview.id),
	]);
	const report = evaluation === null ? null : evaluation.report;
	return { interview, sections, notes, sessions, talkedMs, solutions, report };
});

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

/** What the evaluation found, its secrets from its tree; null before it, or for one skipped. */
function reportOf(evaluation: AssessmentEvaluation | null): StageRecords["report"] {
	if (evaluation === null || evaluation.report.summary === null) return null;
	return { ...evaluation.report, secrets: evaluation.report.summary.tree.secrets };
}
