"use server";

import { type DevTarget, devApplication } from "@/server/scope";
import { workflows } from "@/server/workflows";

/**
 * Development only: the command palette's "Move to the technical interview"
 * (components/dev/technical.tsx), which moves the candidate on to it as the job does. A server action
 * is an endpoint anyone can call, so it refuses outside `next dev`, and acts only on an application to
 * the recruiter's own organization's job, or the candidate's own application (devApplication).
 */

/**
 * Moves the candidate on to the technical interview: the workflow holds its charge, writes its plan
 * and invites them when their assessment is evaluated, and ignores it otherwise.
 */
export async function moveToTechnicalInterview(target: DevTarget): Promise<void> {
	const checked = await devApplication(target);
	await workflows().application.signal(checked.applicationId, "advance", {
		from: { name: "assessment", sub: "evaluated" },
	});
}
