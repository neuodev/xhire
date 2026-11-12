/**
 * The call playground's workflow's reads and writes of its call's row (playground_calls), each one small
 * step on the main queue, safe to retry: a step is marked once, and the video and the failure are
 * written the same however often (@xhire/db, models/playground.ts). The admin's playground polls the
 * row to show each step as the engine reaches it.
 *
 *   readPlaygroundCall → markPlaygroundRecorded → … → savePlaygroundVideo or failPlaygroundCall
 */
import type { PlaygroundCallId } from "@xhire/common";
import { models } from "@xhire/db/node";
import type { PlaygroundCall } from "@xhire/db/schemas";

/**
 * The call as its row stands now; null when there is none by that id.
 *   readPlaygroundCall("5d1c…") → { id: "5d1c…", createdBy: "user_2Z…", video: null, failure: null, … }
 */
export async function readPlaygroundCall(id: PlaygroundCallId): Promise<PlaygroundCall | null> {
	return models.playground.byId(id);
}

/**
 * Egress finished writing the call's recordings, at `at`, the workflow's clock in ms: the first time
 * kept, as a retry marks it again.
 *   { id: "5d1c…", at: 1_790_000_200_000 } → recordedAt 1,790,000,200,000
 */
export async function markPlaygroundRecorded(marked: {
	/** The call. */
	id: PlaygroundCallId;
	/** When, in ms since the epoch. */
	at: number;
}): Promise<void> {
	await models.playground.markRecorded(marked);
}

/**
 * Keeps the key of the call's final video, which the playground plays.
 *   { id: "5d1c…", video: "playground/calls/5d1c…/final.mp4" }
 */
export async function savePlaygroundVideo(saved: {
	/** The call. */
	id: PlaygroundCallId;
	/** Its final video's key in the bucket. */
	video: string;
}): Promise<void> {
	await models.playground.saveVideo(saved);
}

/**
 * Keeps why building the call's video failed, as the step that failed said it, which the playground
 * shows in place of the video.
 *   { id: "5d1c…", failure: "ffmpeg exited with code 1" }
 */
export async function failPlaygroundCall(failed: {
	/** The call. */
	id: PlaygroundCallId;
	/** What went wrong. */
	failure: string;
}): Promise<void> {
	await models.playground.fail(failed);
}
