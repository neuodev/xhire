/**
 * The call playground's workflow (call-playground): one run per admin's test call (@xhire/workflows,
 * playground.ts), which builds the call's final video with the interview's own render activities and
 * keeps each step on the call's row (playground_calls), which the call's steps poll. A finite state
 * machine (state.ts):
 *
 *   waiting ─call-ended→ recording ─awaitRecordings, markPlaygroundRecorded→ rendering
 *     ─planVideo, storeUserSlate, renderSegment × n, renderAudio, composeVideo,
 *      savePlaygroundVideo→ built
 *   recording or rendering ─a step failed for good, failPlaygroundCall→ failed
 *
 * - Our voice agent reaches it only through signalWithStart on CALL_PLAYGROUND_SIGNAL, once the call
 *   closes. A call joined again ends again: a second signal to the run is dropped (state.ts), and one
 *   that starts a new run after the first has ended finds the row settled, and the run ends there.
 * - The heavy steps run on the engine-media queue (activities.ts) and pass only keys, in the call's
 *   folder: playground/calls/5d1c….
 */
import { condition, log } from "@temporalio/workflow";
import { type PlaygroundCallId, safe, storage, type UserId } from "@xhire/common";
import type { PlaygroundCall } from "@xhire/db/schemas";
import type { CallPlaygroundArgs } from "@xhire/workflows";

import {
	awaitRecordings,
	composeVideo,
	failPlaygroundCall,
	markPlaygroundRecorded,
	planVideo,
	readPlaygroundCall,
	renderAudio,
	renderSegment,
	savePlaygroundVideo,
	storeUserSlate,
} from "@/workflows/playground/activities";
import { PlaygroundState } from "@/workflows/playground/state";

/**
 * How long a run waits for the call to end. signalWithStart brings the signal with the start, so a
 * run waits only when started without it, by hand: it then ends, rather than living on.
 */
const END_WAIT = "1 hour";

/** Why a call with nothing to hear has no video: its timeline is empty. */
const NO_SOUND = "The call recorded no sound";

/**
 * Builds a playground call's video once the call ends, and keeps the outcome on its row: the video's
 * key, or why it failed. A run started with no end of the call within END_WAIT ends without one.
 *   signalWithStart("call-playground", { args: [{ callId: "5d1c…" }], signal: "call-ended" })
 *   → row: recordedAt 1,790,000,200,000, then video "playground/calls/5d1c…/final.mp4"
 */
export async function callPlayground({ callId }: CallPlaygroundArgs): Promise<void> {
	const state = new PlaygroundState();
	state.setHandler();

	/** The call's end, which comes with the start: none within END_WAIT ends the run. */
	const ended = await condition(() => state.ended, END_WAIT);
	if (!ended) return log.warn("The call never ended", { callId });

	/** The video, or why it could not be built, kept on the call's row for the playground. */
	const built = await safe(buildCallVideo({ callId, state }));
	if (built.errored()) await failCall({ callId, state, error: built.error() });
}

/**
 * Builds the call's video, unless its row says there is nothing to build: no row by its id, or a video
 * built, or failed, already, by the run a first end of the call started.
 *   { video: null, failure: null }                → built now
 *   { video: "playground/calls/5d1c…/final.mp4" } → left as it is
 */
async function buildCallVideo({
	callId,
	state,
}: {
	callId: PlaygroundCallId;
	state: PlaygroundState;
}): Promise<void> {
	const call = await readPlaygroundCall(callId);
	if (call === null) return log.warn("No playground call has this id", { callId });
	if (isSettled(call)) return log.info("The call's video was settled already", { callId });
	await renderVideo({ callId, userId: call.createdBy, state });
}

/** Whether the call's video is settled: built, or failed. */
function isSettled(call: PlaygroundCall): boolean {
	return call.video !== null || call.failure !== null;
}

/**
 * Waits for the call's recordings, then builds its video from them in its folder, the tester's own
 * slate where their camera is off, and keeps its key; each step marked on the call's row as it is
 * done. A call with no sound throws NO_SOUND, as there is nothing to build.
 */
async function renderVideo({
	callId,
	userId,
	state,
}: {
	callId: PlaygroundCallId;
	userId: UserId;
	state: PlaygroundState;
}): Promise<void> {
	/** The recordings written, in the room named for the call, and the row told when. */
	await awaitRecordings(callId);
	await markPlaygroundRecorded({ id: callId, at: Date.now() });
	state.recorded();

	/** How many segments the timeline cuts into: 0, for a call with no sound, fails it here. */
	const folder = storage.playground.folder(callId);
	const segments = await planVideo(folder);
	if (segments === 0) throw new Error(NO_SOUND);
	await storeUserSlate({ userId, folder });

	/** Each on the container free for it, as none needs another's: 2 → segments 0 and 1. */
	await Promise.all(
		Array.from({ length: segments }, (_, index) => renderSegment({ folder, index })),
	);

	/** The picture is done: the sound, then the two joined, and the row told where the video is. */
	await renderAudio(folder);
	await composeVideo(folder);
	await savePlaygroundVideo({
		id: callId,
		video: storage.applications.interviews.video.final(folder),
	});
	state.built();
}

/** Keeps why the call's video failed on its row, and ends the run there. */
async function failCall({
	callId,
	state,
	error,
}: {
	callId: PlaygroundCallId;
	state: PlaygroundState;
	error: Error;
}): Promise<void> {
	const failure = rootMessage(error);
	log.error("Could not build the call's video", { callId, phase: state.phase, failure });
	await failPlaygroundCall({ id: callId, failure });
	state.failed();
}

/**
 * What went wrong at the bottom of a failure, as the step that failed said it, not what wrapped it on
 * its way to the workflow:
 *   ActivityFailure "Activity task failed" ← ApplicationFailure "ffmpeg exited with code 1"
 *   → "ffmpeg exited with code 1"
 */
function rootMessage(error: Error): string {
	if (error.cause instanceof Error) return rootMessage(error.cause);
	return error.message;
}
