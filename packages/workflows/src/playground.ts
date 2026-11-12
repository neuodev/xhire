import { type PlaygroundCallId, PlaygroundCallIdSchema } from "@xhire/common";
import { z } from "zod";

/**
 * The call playground's workflow, which builds a test call's final video (/admin/calls): once the
 * call has ended, it waits for Egress to finish writing its recordings, renders them on the
 * engine-media worker with the interview's own render activities, and keeps the video's key, or why
 * it failed, on the call's row (playground_calls), which the call's steps show.
 *
 * It is a finite state machine. Our voice agent starts it, once the call closes, with
 * signalWithStart on CALL_PLAYGROUND_SIGNAL. A call joined again ends again, so the signal can
 * arrive twice; the workflow builds the video once. Web terminates it when the call is deleted.
 */
export const CALL_PLAYGROUND_WORKFLOW = "call-playground";

/** One workflow per call: call-playground-5d1c8e2a-…. */
export function callPlaygroundWorkflowId(callId: PlaygroundCallId): string {
	return `${CALL_PLAYGROUND_WORKFLOW}-${callId}`;
}

/** What a run starts with: the call. */
export const CallPlaygroundArgsSchema = z.strictObject({ callId: PlaygroundCallIdSchema });

export type CallPlaygroundArgs = z.infer<typeof CallPlaygroundArgsSchema>;

/** The one signal the workflow takes: the call closed. */
export const CALL_PLAYGROUND_SIGNAL = "call-ended";

/** What the signal carries: nothing, as the call's row holds the rest. */
export const CallPlaygroundEndedSchema = z.strictObject({});

export type CallPlaygroundEnded = z.infer<typeof CallPlaygroundEndedSchema>;
