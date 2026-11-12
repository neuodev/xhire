import { type PlaygroundCallId, PlaygroundCallIdSchema } from "@xhire/common";
import { z } from "zod";

/**
 * The workflow that builds a playground call's final video (/admin/playground/call): once the call
 * has ended, it waits for Egress to finish writing its recordings, renders them on the engine-media
 * worker with the interview's own render activities, and keeps the video's key, or why it failed,
 * on the call's row (playground_calls), which the playground shows step by step.
 *
 * It is a finite state machine. Our voice agent starts it, once the call closes, with
 * signalWithStart on PLAYGROUND_SIGNAL. A call joined again ends again, so the signal can arrive
 * twice; the workflow builds the video once.
 */
export const PLAYGROUND_WORKFLOW = "playground";

/** One workflow per call: playground-5d1c8e2a-…. */
export function playgroundWorkflowId(callId: PlaygroundCallId): string {
	return `${PLAYGROUND_WORKFLOW}-${callId}`;
}

/** What a run starts with: the call. */
export const PlaygroundArgsSchema = z.strictObject({ callId: PlaygroundCallIdSchema });

export type PlaygroundArgs = z.infer<typeof PlaygroundArgsSchema>;

/** The one signal the workflow takes: the call closed. */
export const PLAYGROUND_SIGNAL = "call-ended";

/** What the signal carries: nothing, as the call's row holds the rest. */
export const PlaygroundEndedSchema = z.strictObject({});

export type PlaygroundEnded = z.infer<typeof PlaygroundEndedSchema>;
