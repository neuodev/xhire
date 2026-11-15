"use server";

import {
	type ApplicationId,
	ApplicationIdSchema,
	DEFAULT_SETUP,
	INTERVIEW_KINDS,
	type InterviewKind,
	type Locale,
	newTransactionId,
	type UserId,
	type VoiceSetup,
	VoiceSetupSchema,
} from "@xhire/common";
import type { Interview, User } from "@xhire/db/schemas";
import { interviewStanding, models } from "@xhire/db/worker";
import { after } from "next/server";
import { z } from "zod";

import { requireApplication } from "@/auth/candidate";
import { hasDevTools } from "@/auth/preview";
import { readCurrentDeployment } from "@/deployment/current";
import { agentConnection, type Connection, readCallRoom } from "@/server/livekit";
import { assignVoiceAgent } from "@/server/voice";
import { workflows } from "@/server/workflows";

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
 * so only the development tools' reach may make one (`next dev`, or an allowlisted account on
 * preview: auth/preview.ts): outside it, whatever is sent, a call runs on DEFAULT_SETUP, and nobody
 * can pick a costlier model for theirs.
 *   next dev,                        { kind: "live" } → { kind: "live" }
 *   preview, me@ahmedghait.com       { kind: "live" } → { kind: "live" }
 *   xhire.net, anyone                { kind: "live" } → the default
 */
async function chooseVoiceSetup(voice: unknown): Promise<VoiceSetup> {
	const devTools = await hasDevTools();
	if (!devTools) return DEFAULT_SETUP;
	return VoiceSetupSchema.parse(voice);
}

/**
 * The candidate joining: their first name, which the agent hears them by (a hint at the gender
 * Arabic addresses them in; null when they have given none), and their photo, for their tile.
 * Throws for an unknown user, as only a signed-in one joins.
 */
async function readCandidate(userId: UserId): Promise<User> {
	const user = await models.users.byId(userId);
	if (user === null) throw new Error(`No user ${userId}`);
	return user;
}

/**
 * What a join is answered: the call to connect to, or "filled" when the stage has no seat left for
 * them, or the organisation no credit, so the page says so instead of opening the call.
 */
export type JoinAnswer = Connection | "filled";

/**
 * The screening interview the candidate was invited to, while it is open (@xhire/db,
 * interviewStanding): the page offers the call only then, and this checks again, as the
 * invitation may run out with the page open. Each connect is marked, and holds the invitation open
 * for the call (joinInterview); joining again after a dropped call holds the same interview. `voice`
 * is development's choice (chooseVoiceSetup).
 */
export async function connectScreening(
	applicationId: ApplicationId,
	voice: unknown,
): Promise<JoinAnswer> {
	const { userId } = await requireApplication(applicationId);
	const interview = await joinInterview(applicationId, "screening");
	if (interview === "filled") return "filled";
	const candidate = await readCandidate(userId);
	return agentConnection({
		user: candidate,
		metadata: {
			task: "screening-interview",
			deployment: readCurrentDeployment(),
			applicationId: ApplicationIdSchema.parse(applicationId),
			interviewId: interview.id,
			locale: CALL_LOCALE,
			voice: await chooseVoiceSetup(voice),
			container: await assignVoiceAgent(readCallRoom(interview.id)),
			candidate: { name: candidate.firstName },
		},
	});
}

/**
 * The technical interview the candidate was invited to, while it is open, as connectScreening:
 * its room is its id, as the screening interview's is. `voice` is development's choice (chooseVoiceSetup).
 */
export async function connectTechnical(
	applicationId: ApplicationId,
	voice: unknown,
): Promise<JoinAnswer> {
	const { userId } = await requireApplication(applicationId);
	const interview = await joinInterview(applicationId, "technical");
	if (interview === "filled") return "filled";
	const candidate = await readCandidate(userId);
	return agentConnection({
		user: candidate,
		metadata: {
			task: "technical-interview",
			deployment: readCurrentDeployment(),
			applicationId: ApplicationIdSchema.parse(applicationId),
			interviewId: interview.id,
			locale: CALL_LOCALE,
			voice: await chooseVoiceSetup(voice),
			container: await assignVoiceAgent(readCallRoom(interview.id)),
			candidate: { name: candidate.firstName },
		},
	});
}

/**
 * Wakes the interview's voice agent as its page gets ready, before the lobby (components/call/
 * screening.tsx, technical.tsx), behind a screen saying so, so the container's cold start, 10 to
 * 60 seconds, is over by the time the candidate joins. It only wakes the agent: the join holds the
 * interview and its charge, and assigns the agent again, at once while it is still up. Throws
 * unless the interview is open, as joining would; the page goes on all the same, and the join says
 * why. A public endpoint, so it checks the owner and the kind it is given.
 */
export async function prepareVoiceAgent(
	applicationId: ApplicationId,
	kind: InterviewKind,
): Promise<void> {
	await requireApplication(applicationId);
	const interview = await models.interviews.readByKind({
		applicationId,
		kind: z.enum(INTERVIEW_KINDS).parse(kind),
	});
	if (interview === null || interviewStanding(interview, Date.now()) !== "open")
		throw new Error(`The ${kind} interview is not open`);
	await assignVoiceAgent(readCallRoom(interview.id));
}

/**
 * The application's interview of this kind, joined, or "filled" when no seat could be held for it;
 * throws unless open. The candidate showing up is what takes a seat, so the charge is held here, and the
 * workflow finds it when it settles or cancels; holding again, on a rejoin, gives the same charge.
 * The join's own answer is what counts, as the engine may close the interview between the read and the
 * write, when a charge this call made is given back. The workflow is told to look once the candidate
 * has their token: a call must not depend on Temporal, so a failure only delays that look.
 */
async function joinInterview(
	applicationId: ApplicationId,
	kind: InterviewKind,
): Promise<Interview | "filled"> {
	const interview = await models.interviews.readByKind({ applicationId, kind });
	const now = Date.now();
	if (interview === null || interviewStanding(interview, now) !== "open")
		throw new Error(`The ${kind} interview is not open`);
	const id = newTransactionId();
	const charge = await models.transactions.hold({ id, applicationId, stage: kind });
	if (charge === null) return "filled";
	const joined = await models.interviews.join({ id: interview.id, now });
	if (!joined) {
		if (charge.id === id) await models.transactions.cancel(id);
		throw new Error(`The ${kind} interview is not open`);
	}
	after(() =>
		workflows().application.signal(applicationId, "interview-changed", {
			interviewId: interview.id,
		}),
	);
	return interview;
}
