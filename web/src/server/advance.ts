/**
 * Development only: the command palette's "Advance to the next stage" (components/dev/advance.tsx),
 * which moves the candidate on from wherever they are waiting, without the job's gates. A server action
 * is an endpoint anyone can call, so it refuses outside `next dev`, and acts only on an application to
 * the recruiter's own organization's job, or the candidate's own application (requireDevApplication).
 */
"use server";

import { type DevTarget, requireDevApplication } from "@/server/scope";
import { workflows } from "@/server/workflows";

/**
 * Asks the job's workflow to move the candidate on. The job does it, not this action, as it is the one
 * that tells an application to advance: it writes the move to D1 and counts it, so the two workflows stay
 * in step. It reads where they stand itself, and where the move leaves them (HAND_MOVES, job/state.ts):
 *   queued, not released yet  → released to be read, which needs the organisation's credit
 *   at analysis, analyzed     → screening, inviting
 *   at screening, evaluated   → assessment, inviting
 *   at assessment, submitted  → assessment, holding: released to be evaluated
 *   at assessment, evaluated  → technical, inviting
 *   at screening, invited     → stays: the call is not over
 */
export async function advanceToNextStage(target: DevTarget): Promise<void> {
	/** The application, refused unless this user may act on it, with the job it is to. */
	const application = await requireDevApplication(target);
	/** The job's workflow is told which of its applications to move. */
	await workflows().job.signal(application.jobId, "advance-requested", {
		applicationId: application.applicationId,
	});
}
