"use server";

import {
	LiveKitRoomIdSchema,
	LOCALES,
	type PlaygroundCallId,
	PlaygroundCallIdSchema,
	VoiceSetupSchema,
} from "@xhire/common";
import type { PlaygroundCall } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { z } from "zod";

import { readIdentity } from "@/auth/identity";
import { requireManagement } from "@/auth/management";
import type { JoinAnswer } from "@/server/calls";
import { agentConnection } from "@/server/livekit";
import { assignVoiceAgent } from "@/server/voice";

/**
 * The admin's voice agent playground (/admin/playground/call): a member of our team makes a test
 * call on any setup, in any environment, to check the system works end to end. Making it wakes a
 * voice agent's container for it, joining it dispatches the agent with the `playground-call` task,
 * and each part of the system marks its step on the call's row as it reaches it (schemas/
 * playground.ts), which the page reads until its video is built. Only management may call these;
 * each checks again, as a server action is a public endpoint.
 */

/** What a test call is made with: the setup it talks through, and the language it is held in. */
const PlaygroundSetupSchema = z.strictObject({
	voice: VoiceSetupSchema,
	locale: z.enum(LOCALES),
});

/**
 * Makes a test call on `setup`, its voice agent's container woken for it before the lobby, as an
 * interview's is: under `next dev` none is (assignVoiceAgent), and the agent on this machine takes
 * it. Returns the call, whose id is its room.
 *   { voice: DEFAULT_SETUP, locale: "en" } → "5d1c…", seated on voice-agent-0
 */
export async function startPlaygroundCall(setup: unknown): Promise<PlaygroundCallId> {
	const userId = await requireManagement();
	const parsed = PlaygroundSetupSchema.parse(setup);
	const id = PlaygroundCallIdSchema.parse(crypto.randomUUID());
	const container = await assignVoiceAgent(LiveKitRoomIdSchema.parse(id));
	await models.playground.create({
		id,
		createdBy: userId,
		locale: parsed.locale,
		voice: parsed.voice,
		container,
		createdAt: Date.now(),
	});
	return id;
}

/**
 * Opens the test call its maker joins from the lobby, on the setup it was made with: the lobby's
 * own choice (`_voice`, development's dialog) is ignored. The agent is seated again, so a container
 * that went to sleep in the lobby wakes. Throws for a call that is not theirs.
 */
export async function connectPlaygroundCall(
	callId: PlaygroundCallId,
	_voice: unknown,
): Promise<JoinAnswer> {
	const userId = await requireManagement();
	const call = await readOwnCall(callId, userId);
	const container = await assignVoiceAgent(LiveKitRoomIdSchema.parse(call.id));
	const identity = await readIdentity(userId);
	return agentConnection(userId, {
		task: "playground-call",
		callId: call.id,
		locale: call.locale,
		voice: call.voice,
		container,
		caller: { name: identity.firstName },
	});
}

/**
 * The test call as it stands now, each step it reached, for the page to follow until its video is
 * built or failed; null for a call that is not the signed-in member's.
 */
export async function readPlaygroundCall(callId: unknown): Promise<PlaygroundCall | null> {
	const userId = await requireManagement();
	const id = PlaygroundCallIdSchema.safeParse(callId);
	if (!id.success) return null;
	const call = await models.playground.byId(id.data);
	if (call === null || call.createdBy !== userId) return null;
	return call;
}

/** The member's own test call; throws for one that does not exist or is someone else's. */
async function readOwnCall(
	callId: PlaygroundCallId,
	userId: PlaygroundCall["createdBy"],
): Promise<PlaygroundCall> {
	const call = await models.playground.byId(PlaygroundCallIdSchema.parse(callId));
	if (call === null || call.createdBy !== userId) throw new Error("No such test call");
	return call;
}
