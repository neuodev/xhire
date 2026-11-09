/**
 * Development only: the command palette's "Rewind the application to the assessment"
 * (components/dev/assessment.tsx). A server action is an endpoint anyone can call, so it refuses
 * outside `next dev`, and acts only on an application to the recruiter's own organization's job,
 * or the candidate's own application (requireDevApplication).
 */
"use server";

import { storage } from "@xhire/common";
import { models } from "@xhire/db/worker";

import { readScreeningPhase } from "@/server/assessments/screening";
import { deleteAll } from "@/server/bucket";
import { type DevTarget, requireDevApplication } from "@/server/scope";
import { workflows } from "@/server/workflows";

/**
 * Why an application rewound to its assessment had its run ended, as Temporal's history shows
 * it.
 */
const REWIND_ASSESSMENT_REASON =
	"Rewound to the assessment in development: everything after its assignment is deleted, to invite again";

/**
 * Takes the application back to the moment the candidate moved on to the assessment, and runs
 * its workflow again from there, assigning it and inviting the candidate afresh, as the rewinds
 * in server/inspect.ts do for the stages before it:
 *
 *   1. one never assigned the assessment is refused, before anything changes;
 *   2. its open run is ended, so nothing writes while the rest is deleted;
 *   3. the assessment's rows, and the technical interview's after it, are deleted from D1
 *      (models.dev.rewindToAssessment);
 *   4. the assessment's folder is deleted from the bucket (applications/<application>/assessment):
 *      the repository's archive, and what evaluating it sent Clef; and so is the technical
 *      interview's, which followed it;
 *   5. `advance` is sent, which starts a fresh run, finding the interview over: it assigns the
 *      assessment and emails the invitation again.
 *
 * Screening and the screening interview stay, and so do the application, the candidate and their
 * CV.
 */
export async function rewindToAssessment(target: DevTarget): Promise<void> {
	/** The application, refused unless this user may act on it. */
	const checked = await requireDevApplication(target);
	/** Step 1: nothing has changed yet when one never assigned is refused. */
	const assigned = await models.assessments.submissions.readSubmission(checked.applicationId);
	if (assigned === null) throw new Error("The assessment was never assigned to this candidate");
	/** Steps 2 to 5, in that order: the run ended before anything it could write is deleted. */
	await workflows().application.terminate(checked.applicationId, REWIND_ASSESSMENT_REASON);
	await models.dev.rewindToAssessment(checked.applicationId);
	await deleteAll([
		storage.applications.assessment.folder(checked.applicationId),
		storage.applications.interviews.technical.folder(checked.applicationId),
	]);
	const from = await readScreeningPhase(checked.applicationId);
	await workflows().application.signal(checked.applicationId, "advance", { from });
}
