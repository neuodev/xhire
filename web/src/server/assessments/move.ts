"use server";

import { readScreeningPhase } from "@/server/assessments/screening";
import { type DevTarget, devApplication } from "@/server/scope";
import { workflows } from "@/server/workflows";

/**
 * Development only: the command palette's "Move to assessment" (components/dev/assessment.tsx),
 * which moves the candidate on to their job's assessment, as the job does for one who held the call
 * and no one does yet for one who did not. A server action is an endpoint anyone can call, so it
 * refuses outside `next dev`, and acts only on an application to the recruiter's own organization's
 * job (devApplication).
 */

/**
 * Moves the candidate on to their job's assessment: the workflow assigns it and invites them once
 * the screening interview is over, and ignores it before.
 */
export async function moveToAssessment(target: DevTarget): Promise<void> {
	const checked = await devApplication(target);
	const from = await readScreeningPhase(checked.applicationId);
	await workflows().application.signal(checked.applicationId, "advance", { from });
}
