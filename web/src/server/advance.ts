"use server";

import type { ApplicationIdlePhase } from "@xhire/workflows";

import { readScreeningPhase } from "@/server/assessments/screening";
import { type DevTarget, devApplication } from "@/server/scope";
import { workflows } from "@/server/workflows";

/**
 * Development only: the command palette's "Advance to the next stage" (components/dev/advance.tsx),
 * which moves the candidate on from wherever they are waiting, without the job's gates. A server action
 * is an endpoint anyone can call, so it refuses outside `next dev`, and acts only on an application to
 * the recruiter's own organization's job, or the candidate's own application (devApplication).
 */

/** The phases a candidate waits at that are always named the same; screening's depends on the call. */
const WAITING_PHASES: readonly ApplicationIdlePhase[] = [
	{ name: "analysis", sub: "analyzed" },
	{ name: "assessment", sub: "submitted" },
	{ name: "assessment", sub: "evaluated" },
];

/**
 * Tells the workflow to advance the candidate from each phase they could be waiting at. It moves them
 * only from the one they are at, and ignores the rest. Each move lands in a phase with work to do, which
 * no other names, so one advance never leads to a second:
 *   at analysis, analyzed     → screening, inviting
 *   at screening, evaluated   → assessment, inviting
 *   at assessment, submitted  → assessment, holding: released to be evaluated
 *   at assessment, evaluated  → technical, inviting
 *   at screening, invited     → stays: the call is not over
 */
export async function advanceToNextStage(target: DevTarget): Promise<void> {
	const checked = await devApplication(target);
	const screening = await readScreeningPhase(checked.applicationId);
	await Promise.all(
		[...WAITING_PHASES, screening].map((from) =>
			workflows().application.signal(checked.applicationId, "advance", { from }),
		),
	);
}
