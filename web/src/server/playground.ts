"use server";

import {
	LiveKitRoomIdSchema,
	LOCALES,
	type PlaygroundCallId,
	PlaygroundCallIdSchema,
	route,
	storage,
	VoiceSetupSchema,
} from "@xhire/common";
import { CursorSchema, models, type Page, type PlaygroundCall } from "@xhire/db/worker";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireManagement } from "@/auth/management";
import { readCurrentDeployment } from "@/deployment/current";
import { deleteAll } from "@/server/bucket";
import type { JoinAnswer } from "@/server/calls";
import { agentConnection } from "@/server/livekit";
import { assignVoiceAgent } from "@/server/voice";
import { workflows } from "@/server/workflows";

/**
 * The admin's voice agent test calls (/admin/calls): a member of our team makes a test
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
	const caller = await models.users.byId(userId);
	if (caller === null) throw new Error(`No user ${userId}`);
	return agentConnection({
		user: caller,
		metadata: {
			task: "playground-call",
			deployment: readCurrentDeployment(),
			callId: call.id,
			locale: call.locale,
			voice: call.voice,
			container,
			caller: { name: caller.firstName },
		},
	});
}

/**
 * A test call as it stands now, each step it reached, for its steps' page to follow until its video
 * is built or failed: any of our team's, as the list shows them all; null for an id that is no
 * call's. Only its maker joins it (connectPlaygroundCall).
 */
export async function readPlaygroundCall(callId: unknown): Promise<PlaygroundCall | null> {
	await requireManagement();
	const id = PlaygroundCallIdSchema.safeParse(callId);
	if (!id.success) return null;
	return models.playground.byId(id.data);
}

/**
 * Deletes a test call, all of it, for any member of our team: its workflow stopped first, so its
 * render writes nothing more (none running is fine), then every file in its folder (recordings,
 * transcript, video and what built it), then its row. Each step can run again after one that failed,
 * so a delete tried again finishes what the last left.
 *   deletePlaygroundCall("5d1c…") → playground/calls/5d1c…/ emptied, the row gone, the list without it
 */
export async function deletePlaygroundCall(callId: unknown): Promise<void> {
	const userId = await requireManagement();
	const id = PlaygroundCallIdSchema.parse(callId);
	await workflows().callPlayground.terminate({ callId: id }, `Deleted by ${userId}`);
	await deleteAll([storage.playground.folder(id)]);
	await models.playground.delete(id);
	revalidatePath(route("adminCalls"));
}

/** How many test calls a page of the list holds: more than a screen's rows. */
const PAGE_SIZE = 30;

/**
 * A page of our team's test calls, the latest made first, after the cursor the page before gave
 * (null for the first), for the list's infinite scroll (usePages).
 *   loadPlaygroundCalls(null) → { items: [30 calls], next: "eyJ…" }
 */
export async function loadPlaygroundCalls(after: string | null): Promise<Page<PlaygroundCall>> {
	await requireManagement();
	return models.playground.page({ limit: PAGE_SIZE, after: CursorSchema.nullable().parse(after) });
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
