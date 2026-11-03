import type { ApplicationId } from "@xhire/common";

import {
	APPLICATION_SIGNALS,
	APPLICATION_WORKFLOW,
	ApplicationArgsSchema,
	type ApplicationSignal,
	applicationWorkflowId,
	type SignalPayload,
} from "@/application";
import type { SignalResult, Temporal } from "@/client/temporal";

/**
 * The application workflow, as web drives it:
 *
 *   await workflows.application.signal(applicationId, "applied", {});
 *   await workflows.application.signal(applicationId, "resume", {});
 */
export class ApplicationWorkflow {
	constructor(private readonly temporal: Temporal) {}

	/**
	 * Tells the application's workflow what happened, on the event's own signal (`signal`), with
	 * its payload, starting the workflow when no run is open. The payload is checked against the
	 * signal's schema before it is sent (APPLICATION_SIGNALS). Safe to send again: the workflow
	 * ignores an event that changes nothing.
	 */
	async signal<S extends ApplicationSignal>(
		applicationId: ApplicationId,
		signal: S,
		payload: SignalPayload<S>,
	): Promise<SignalResult> {
		const args = ApplicationArgsSchema.parse({ applicationId });
		return this.temporal.signalWithStart({
			type: APPLICATION_WORKFLOW,
			id: applicationWorkflowId(args.applicationId),
			args: [args],
			signal,
			input: APPLICATION_SIGNALS[signal].parse(payload),
		});
	}

	/**
	 * Ends the application's open run, if there is one: development's rewinds only, before what
	 * the run wrote is deleted (web/src/server/inspect.ts, web/src/server/assessments/rewind.ts).
	 * "not-running" when none is open.
	 */
	async terminate(
		applicationId: ApplicationId,
		reason: string,
	): Promise<"terminated" | "not-running"> {
		const args = ApplicationArgsSchema.parse({ applicationId });
		return this.temporal.terminate({ id: applicationWorkflowId(args.applicationId), reason });
	}
}
