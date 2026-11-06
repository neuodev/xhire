"use server";

import { type ApplicationId, type InterviewId, storage } from "@xhire/common";
import { models } from "@xhire/db/worker";

import { deleteAll } from "@/server/bucket";
import { type DevTarget, devApplication } from "@/server/scope";
import { workflows } from "@/server/workflows";

/**
 * Development only: the command palette's two rewinds of the technical interview
 * (components/dev/technical.tsx). A server action is an endpoint anyone can call, so each refuses
 * outside `next dev`, and acts only on an application to the recruiter's own organization's job, or
 * the candidate's own application (devApplication).
 */

/** Why an application rewound to before its technical interview had its run ended, as Temporal's history shows it. */
const REWIND_PRE_TECHNICAL_REASON =
	"Rewound to before the technical interview in development: its charge, plan and invitation are deleted, to do them again";

/**
 * Takes the application back to before the technical interview, before its charge is held, its plan
 * written and the candidate invited, and runs its workflow again from there, paying Sonnet for a new
 * plan, as server/assessments/rewind.ts does for the assessment:
 *
 *   1. one whose assessment was never evaluated is refused, before anything changes;
 *   2. its open run is ended, so nothing writes while the rest is deleted;
 *   3. the interview's rows are deleted from D1 (models.dev.rewindPreTechnicalInterview);
 *   4. its calls, its plan and the prompts it was written from, and the HEAD packed for it, are
 *      deleted from the bucket;
 *   5. `advance` is sent, which starts a fresh run, finding the assessment evaluated.
 *
 * Screening, the screening interview and the assessment stay, and so do the application, the
 * candidate and their CV.
 */
export async function rewindPreTechnicalInterview(target: DevTarget): Promise<void> {
	const { applicationId } = await devApplication(target);
	const evaluation = await models.assessments.evaluations.get(applicationId);
	if (evaluation === null) throw new Error("This candidate's assessment was never evaluated");
	const interview = await models.interviews.readByKind({ applicationId, kind: "technical" });
	await workflows().application.terminate(applicationId, REWIND_PRE_TECHNICAL_REASON);
	await models.dev.rewindPreTechnicalInterview(applicationId);
	await deleteAll([
		storage.calls.folder(applicationId, "technical"),
		storage.assessment.head(applicationId),
		...buildPlanFolders(applicationId, interview?.id),
	]);
	await workflows().application.signal(applicationId, "advance", {
		from: { name: "assessment", sub: "evaluated" },
	});
}

/** Where this interview's plan and the prompts it was written from are; none for no interview. */
function buildPlanFolders(
	applicationId: ApplicationId,
	interviewId: InterviewId | undefined,
): string[] {
	if (interviewId === undefined) return [];
	return [
		storage.prompts.interview(applicationId, interviewId),
		storage.plans.folder(applicationId, interviewId),
	];
}

/** Why an application reopened at its technical interview's invitation had its run ended. */
const REOPEN_TECHNICAL_REASON =
	"Rewound to just after the technical interview's invitation in development: its calls are wiped, its plan kept";

/**
 * Takes the application back to just after the candidate was invited to the technical interview.
 *
 * With a plan, the interview is the one the candidate was invited to, reopened, so the call holds
 * the assessment review again with no Sonnet asked, as rewindPostScreeningInterviewInvitation
 * (server/inspect.ts) does for the screening interview:
 *
 *   1. its open run is ended, so nothing writes while the rest is wiped;
 *   2. D1 takes the interview back to just invited, its plan kept and all its calls wrote gone, its
 *      charge held again (models.dev.reopenTechnicalInterview);
 *   3. its calls are deleted from the bucket; its plan, and the HEAD packed for it, stay;
 *   4. a `resume` is sent, which starts a fresh run, finding the candidate invited: it waits for
 *      the call.
 *
 * With none (never invited, or invited by this rewind before), it writes a bare invitation open for
 * a week, with no plan, sections or charge, and ends no run (models.dev.
 * rewindPostTechnicalInterviewInvitation), so the editor and the call can be tried without paying
 * Sonnet: the call is then the coding question alone. rewindPreTechnicalInterview writes a plan.
 */
export async function rewindPostTechnicalInterviewInvitation(target: DevTarget): Promise<void> {
	const { applicationId } = await devApplication(target);
	const interview = await models.interviews.readByKind({ applicationId, kind: "technical" });
	const sections = await readPlannedSections(interview?.id);
	if (sections === 0) return models.dev.rewindPostTechnicalInterviewInvitation(applicationId);
	await workflows().application.terminate(applicationId, REOPEN_TECHNICAL_REASON);
	await models.dev.reopenTechnicalInterview({ applicationId, now: Date.now() });
	await deleteAll([storage.calls.folder(applicationId, "technical")]);
	await workflows().application.signal(applicationId, "resume", {});
}

/** How many sections the interview's plan has; none for no interview. */
async function readPlannedSections(interviewId: InterviewId | undefined): Promise<number> {
	if (interviewId === undefined) return 0;
	const sections = await models.interviews.readSections(interviewId);
	return sections.length;
}
