"use server";

import type { ApplicationId, InterviewId } from "@xhire/common";
import type { Code } from "@xhire/db/schemas";
import { interviewStanding, models } from "@xhire/db/worker";

import { requireApplication } from "@/auth/candidate";

/**
 * The code a candidate writes in their technical interview, kept as they type
 * (components/call/autosave.ts). Public endpoints, so each rechecks the owner, and keeps code only
 * while the interview is open. The time is the server's: the candidate can't forge it.
 */

/** Whether the code was kept, or the interview is closed (ended or expired) and keeps no more. */
export type Kept = "kept" | "closed";

/** Saves the code as the interview's, which the editor comes back with. */
export async function saveCode(applicationId: ApplicationId, code: Code): Promise<Kept> {
	const interviewId = await openInterview(applicationId);
	if (interviewId === null) return "closed";
	await models.interviews.saveCode({ ...code, interviewId, savedAt: Date.now() });
	return "kept";
}

/** Keeps the code the candidate paused on as a snapshot, and saves it. */
export async function snapshotCode(applicationId: ApplicationId, code: Code): Promise<Kept> {
	const interviewId = await openInterview(applicationId);
	if (interviewId === null) return "closed";
	await models.interviews.addSnapshot({ ...code, interviewId, takenAt: Date.now() });
	return "kept";
}

/** The candidate's technical interview while it is open; null once it is not. */
async function openInterview(applicationId: ApplicationId): Promise<InterviewId | null> {
	await requireApplication(applicationId);
	const interview = await models.interviews.ofApplication({ applicationId, kind: "technical" });
	if (interview === null || interviewStanding(interview, Date.now()) !== "open") return null;
	return interview.id;
}
