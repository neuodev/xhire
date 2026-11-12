import type { SignalResult, Temporal } from "@/client/temporal";
import {
	PLAYGROUND_SIGNAL,
	PLAYGROUND_WORKFLOW,
	type PlaygroundArgs,
	PlaygroundArgsSchema,
	playgroundWorkflowId,
} from "@/playground";

/**
 * The playground workflow, as our voice agent drives it once a test call closes:
 *
 *   await workflows.playground.end({ callId });
 */
export class PlaygroundWorkflow {
	constructor(private readonly temporal: Temporal) {}

	/**
	 * Tells the call's workflow the call ended, starting it when none runs. Safe to send again: the
	 * workflow builds the video once.
	 */
	async end(args: PlaygroundArgs): Promise<SignalResult> {
		const parsed = PlaygroundArgsSchema.parse(args);
		return this.temporal.signalWithStart({
			type: PLAYGROUND_WORKFLOW,
			id: playgroundWorkflowId(parsed.callId),
			args: [parsed],
			signal: PLAYGROUND_SIGNAL,
			input: {},
		});
	}
}
