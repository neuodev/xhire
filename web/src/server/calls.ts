"use server";

import type { Locale, UserId } from "@xhire/common";
import { interviewStanding, models } from "@xhire/db/worker";

import { requireApplication } from "@/auth/candidate";
import { readIdentity } from "@/auth/identity";
import { agentConnection, type Connection } from "@/server/livekit";

/**
 * Voice calls with our agent about one of the candidate's applications. Public endpoints, so
 * each rechecks the owner; agentConnection parses the metadata.
 */

/**
 * The language every call is held in, whatever the candidate's interface is in: the agent's
 * prompt, speech-to-text and voice all follow it (agents/src/main.ts).
 */
const CALL_LOCALE: Locale = "ar";

/**
 * The candidate as the agent hears of them: their first name from Clerk, a hint at the gender
 * Arabic addresses them in, or null when their account has none.
 */
async function candidateOf(userId: UserId): Promise<{ name: string | null }> {
	const identity = await readIdentity(userId);
	return { name: identity.firstName };
}

/**
 * The screening interview the candidate was invited to, while it is open (@xhire/db,
 * interviewStanding): the page offers the call only then, and this checks again, as the
 * invitation may run out with the page open. Marks the interview started at the first join;
 * joining again after a dropped call holds the same interview.
 */
export async function connectScreening(applicationId: string): Promise<Connection> {
	const { userId } = await requireApplication(applicationId);
	const interview = await models.interviews.ofApplication({ applicationId, kind: "screening" });
	const now = Date.now();
	if (interview === null || interviewStanding(interview, now) !== "open")
		throw new Error("The screening interview is not open");
	await models.interviews.start({ id: interview.id, startedAt: now });
	return agentConnection(userId, {
		task: "screening-interview",
		applicationId,
		interviewId: interview.id,
		locale: CALL_LOCALE,
		candidate: await candidateOf(userId),
	});
}

/**
 * The technical interview, once the candidate has one: its room is its id, as the screening
 * interview's is. No invitation gates it yet beyond being there.
 */
export async function connectTechnical(applicationId: string): Promise<Connection> {
	const { userId } = await requireApplication(applicationId);
	const interview = await models.interviews.ofApplication({ applicationId, kind: "technical" });
	if (interview === null) throw new Error("The technical interview is not there yet");
	return agentConnection(userId, {
		task: "technical-interview",
		applicationId,
		interviewId: interview.id,
		locale: CALL_LOCALE,
		candidate: await candidateOf(userId),
	});
}
