import { log, setHandler } from "@temporalio/workflow";
import { CallPlaygroundEndedSchema } from "@xhire/workflows";

import { callEndedSignal } from "@/workflows/playground/signal";

/**
 * Where a playground call's run stands, each phase moved on from the one before it, never back:
 *
 *   waiting    for the call-ended signal
 *   recording  the call ended: Egress finishing its recordings
 *   rendering  the recordings are written: the video being built on engine-media
 *   built      the video is built, its key on the call's row (final)
 *   failed     a step failed for good, why on the call's row (final)
 */
export type PlaygroundPhase = "waiting" | "recording" | "rendering" | "built" | "failed";

/**
 * What the call playground's workflow knows: the phase it is in. The call-ended signal moves it on from
 * waiting, once (`receive`): a call joined again ends again, and its second signal changes nothing.
 * The workflow moves it on through the rest as each step is done.
 *
 *   const state = new PlaygroundState();   // waiting
 *   state.receive();                       // true: recording
 *   state.receive();                       // false: still recording
 *   state.recorded();                      // rendering
 *   state.built();                         // built
 */
export class PlaygroundState {
	/** The phase the run is in. */
	private current: PlaygroundPhase = "waiting";

	/** The phase the run is in. */
	get phase(): PlaygroundPhase {
		return this.current;
	}

	/** Whether the call has ended: every phase after waiting. */
	get ended(): boolean {
		return this.current !== "waiting";
	}

	/**
	 * Takes the call-ended signal, from now on: each checked against CallPlaygroundEndedSchema and
	 * applied (`receive`); one this build does not know, or one after the first, is logged and dropped.
	 */
	setHandler(): void {
		setHandler(callEndedSignal, (input) => {
			const parsed = CallPlaygroundEndedSchema.safeParse(input);
			if (!parsed.success) {
				log.warn("Rejected an input the workflow does not know", { input });
				return;
			}
			const received = this.receive();
			if (!received) log.info("Rejected a second end of the call", { phase: this.current });
		});
	}

	/**
	 * The call ended: waiting moves on to recording, and says it did. In any later phase it changes
	 * nothing, and says so.
	 *   waiting → recording, true;  rendering → rendering, false
	 */
	receive(): boolean {
		if (this.current !== "waiting") return false;
		this.current = "recording";
		return true;
	}

	/** Egress finished writing the recordings: recording → rendering. */
	recorded(): void {
		this.current = "rendering";
	}

	/** The video is built and its key kept: rendering → built. */
	built(): void {
		this.current = "built";
	}

	/** A step failed for good, and why is kept: recording or rendering → failed. */
	failed(): void {
		this.current = "failed";
	}
}
