import type { SignalResult, Temporal } from "@/client/temporal";
import {
	CALL_PLAYGROUND_SIGNAL,
	CALL_PLAYGROUND_WORKFLOW,
	type CallPlaygroundArgs,
	CallPlaygroundArgsSchema,
	callPlaygroundWorkflowId,
} from "@/playground";

/**
 * The call playground's workflow, as our voice agent drives it once a test call closes, and as web
 * stops it when the call is deleted:
 *
 *   await workflows.callPlayground.end({ callId });
 *   await workflows.callPlayground.terminate({ callId }, "deleted by user_2Z…");
 */
export class CallPlaygroundWorkflow {
	constructor(private readonly temporal: Temporal) {}

	/**
	 * Tells the call's workflow the call ended, starting it when none runs. Safe to send again: the
	 * workflow builds the video once.
	 */
	async end(args: CallPlaygroundArgs): Promise<SignalResult> {
		const parsed = CallPlaygroundArgsSchema.parse(args);
		return this.temporal.signalWithStart({
			type: CALL_PLAYGROUND_WORKFLOW,
			id: callPlaygroundWorkflowId(parsed.callId),
			args: [parsed],
			signal: CALL_PLAYGROUND_SIGNAL,
			input: {},
		});
	}

	/**
	 * Stops the call's workflow, its render with it, saying `reason` in its history, so it writes
	 * nothing more for a call being deleted; "not-running" when none runs (never started, or done).
	 */
	async terminate(args: CallPlaygroundArgs, reason: string): Promise<"terminated" | "not-running"> {
		const parsed = CallPlaygroundArgsSchema.parse(args);
		return this.temporal.terminate({ id: callPlaygroundWorkflowId(parsed.callId), reason });
	}
}
