/**
 * Development only: the command palette's "Move to the technical interview"
 * (components/dev/technical.tsx), which moves the candidate on to it as the job does. A server action
 * is an endpoint anyone can call, so it refuses outside `next dev`, and acts only on an application to
 * the recruiter's own organization's job, or the candidate's own application (requireDevApplication).
 */
"use server";

import { type DevTarget, requireDevApplication } from "@/server/scope";
import { workflows } from "@/server/workflows";

/**
 * Moves the candidate on to the technical interview: the workflow holds its charge, writes its plan
 * and invites them when their assessment is evaluated, and ignores it otherwise.
 */
export async function moveToTechnicalInterview(target: DevTarget): Promise<void> {
	/** The application, refused unless this user may act on it. */
	const checked = await requireDevApplication(target);
	/** The workflow is told the candidate is moving on from an evaluated assessment. */
	await workflows().application.signal(checked.applicationId, "advance", {
		from: { name: "assessment", sub: "evaluated" },
	});
}
