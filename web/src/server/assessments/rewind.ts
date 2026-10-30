"use server";

import { models } from "@xhire/db/worker";

import { deleteAll } from "@/server/bucket";
import { type DevTarget, devApplication } from "@/server/scope";
import { workflows } from "@/server/workflows";

/**
 * Development only: the command palette's "Rewind the application to the assessment"
 * (components/dev/assessment.tsx). A server action is an endpoint anyone can call, so it refuses
 * outside `next dev`, and acts only on an application to the recruiter's own organization's job,
 * or the candidate's own application (devApplication).
 */

/**
 * Why an application rewound to its assessment had its run ended and reset, as Temporal's
 * history shows it.
 */
const REWIND_ASSESSMENT_REASON =
	"Rewound to the assessment in development: everything after its assignment is deleted, to invite again";

/**
 * Takes the application back to the moment the candidate moved on to the assessment:
 *
 *   1. finds that moment in the workflow's history;
 *   2. ends the open run, so nothing writes while the rest is deleted;
 *   3. deletes the assessment's rows from D1 (models.dev.rewindToAssessment);
 *   4. deletes the repository's archive from the bucket;
 *   5. resets the run to that moment, which assigns the assessment and emails the invitation again.
 *
 * Screening and the interview stay. Refused when the assessment was never assigned.
 */
export async function rewindToAssessment(target: DevTarget): Promise<void> {
	const checked = await devApplication(target);
	const application = workflows().application;
	const assignment = await application.assessmentAssignment(checked.applicationId);
	if (assignment === null) throw new Error("The assessment was never assigned to this candidate");
	await application.terminate(checked.applicationId, REWIND_ASSESSMENT_REASON);
	await models.dev.rewindToAssessment(checked.applicationId);
	await deleteAll([`assessments/${checked.applicationId}/`]);
	await application.rewindTo(checked.applicationId, {
		assignment,
		reason: REWIND_ASSESSMENT_REASON,
	});
}
