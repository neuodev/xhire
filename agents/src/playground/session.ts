/**
 * A playground test call kept in D1 (playground_calls) from the agent's side, and handed to the
 * engine once it closed, so the playground shows which step of the system worked:
 *
 *   the session starts → joinedAt
 *   the session closes → endedAt, then the call playground's workflow told, which renders the
 *                        call's video
 *
 * Each step is marked once (models.playground), so a rejoin's second session keeps the first times.
 * A write that fails is logged and the call goes on: the test matters more than its record, and the
 * step left null shows the tester what failed.
 */
import { log, voice } from "@livekit/agents";
import { type Deployment, type PlaygroundCallId, type RetryPolicy, safe } from "@xhire/common";

import { models } from "@/database";
import { workflows } from "@/workflows";

/**
 * How telling the workflow the call ended is tried again, Temporal being a moment away, as an
 * interview's look is (interview/session.ts, HINT_RETRY). Safe to repeat, as the workflow renders
 * the video once. 5 attempts wait at most 1 + 2 + 4 + 8 = 15 s.
 */
const END_RETRY: RetryPolicy = {
	maximumAttempts: 5,
	initialInterval: "1s",
	backoffCoefficient: 2,
	maximumInterval: "8s",
};

/**
 * Tells the call playground's workflow the call ended, starting it, so it renders the video. One
 * that never gets through leaves the call without a video, which its steps show, and is logged.
 */
export async function announcePlaygroundEnd({
	callId,
	deployment,
}: {
	callId: PlaygroundCallId;
	deployment: Deployment;
}): Promise<void> {
	const ended = await safe(() => workflows(deployment).callPlayground.end({ callId }), END_RETRY);
	if (ended.errored())
		log().error({ err: ended.error(), callId }, "could not tell the call playground's workflow");
}

/** Marks the call joined now, logging a write that fails. */
async function markJoined(callId: PlaygroundCallId): Promise<void> {
	const marked = await safe(models.playground.markJoined({ id: callId, at: Date.now() }));
	if (marked.errored())
		log().warn({ err: marked.error(), callId }, "could not mark the call joined");
}

/**
 * Marks the call ended now, then tells the workflow, which should find it so: the end is written
 * first, and its failing does not keep the workflow from being told.
 */
async function closePlaygroundCall({
	callId,
	deployment,
}: {
	callId: PlaygroundCallId;
	deployment: Deployment;
}): Promise<void> {
	const marked = await safe(models.playground.markEnded({ id: callId, at: Date.now() }));
	if (marked.errored())
		log().warn({ err: marked.error(), callId }, "could not mark the call ended");
	await announcePlaygroundEnd({ callId, deployment });
}

/**
 * Keeps the call in D1 once its session started: joined now, ended as it closes, when the workflow is
 * also told. `onClose` gives what the job must wait for before it ends, so neither is cut off.
 *
 *   started at 10:00, closed at 10:02 → { joinedAt: 10:00, endedAt: 10:02 }, and the video rendered
 */
export function trackPlaygroundSession({
	session,
	callId,
	deployment,
	onClose,
}: {
	/** The call's session, started. */
	session: voice.AgentSession;
	/** The test call. */
	callId: PlaygroundCallId;
	/** The call's deployment, whose workflow renders its video. */
	deployment: Deployment;
	/** Told what to wait for once the session closes. */
	onClose: (closing: Promise<void>) => void;
}): void {
	void markJoined(callId);
	session.on(voice.AgentSessionEventTypes.Close, () =>
		onClose(closePlaygroundCall({ callId, deployment })),
	);
}
