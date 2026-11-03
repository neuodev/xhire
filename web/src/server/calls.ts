"use server";

import {
	type ApplicationId,
	ApplicationIdSchema,
	DEFAULT_VOICE,
	type InterviewKind,
	type Locale,
	type UserId,
	type VoiceSetup,
	VoiceSetupSchema,
} from "@xhire/common";
import type { Interview } from "@xhire/db/schemas";
import { interviewStanding, models } from "@xhire/db/worker";

import { requireApplication } from "@/auth/candidate";
import { readIdentity } from "@/auth/identity";
import { isDev } from "@/env";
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
 * What the call talks through. These are public endpoints and the choice comes from the browser,
 * so only development may make one: outside it, whatever is sent, a call runs on DEFAULT_VOICE, and
 * nobody can pick a costlier model for theirs.
 *   development, { kind: "live" }  → { kind: "live" }
 *   production,  { kind: "live" }  → the default
 */
function voiceOf(voice: unknown): VoiceSetup {
	if (!isDev()) return DEFAULT_VOICE.setup;
	return VoiceSetupSchema.parse(voice);
}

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
 * joining again after a dropped call holds the same interview. `voice` is development's choice
 * (voiceOf).
 */
export async function connectScreening(
	applicationId: ApplicationId,
	voice: unknown,
): Promise<Connection> {
	const { userId } = await requireApplication(applicationId);
	const interview = await startInterview(applicationId, "screening");
	return agentConnection(userId, {
		task: "screening-interview",
		applicationId: ApplicationIdSchema.parse(applicationId),
		interviewId: interview.id,
		locale: CALL_LOCALE,
		voice: voiceOf(voice),
		candidate: await candidateOf(userId),
	});
}

/**
 * The technical interview the candidate was invited to, while it is open, as connectScreening:
 * its room is its id, as the screening interview's is. `voice` is development's choice (voiceOf).
 */
export async function connectTechnical(
	applicationId: ApplicationId,
	voice: unknown,
): Promise<Connection> {
	const { userId } = await requireApplication(applicationId);
	const interview = await startInterview(applicationId, "technical");
	return agentConnection(userId, {
		task: "technical-interview",
		applicationId: ApplicationIdSchema.parse(applicationId),
		interviewId: interview.id,
		locale: CALL_LOCALE,
		voice: voiceOf(voice),
		candidate: await candidateOf(userId),
	});
}

/** The application's interview of this kind, marked started at the first join; throws unless open. */
async function startInterview(
	applicationId: ApplicationId,
	kind: InterviewKind,
): Promise<Interview> {
	const interview = await models.interviews.ofApplication({ applicationId, kind });
	const now = Date.now();
	if (interview === null || interviewStanding(interview, now) !== "open")
		throw new Error(`The ${kind} interview is not open`);
	await models.interviews.start({ id: interview.id, startedAt: now });
	return interview;
}
