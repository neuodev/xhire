import {
	APPLICATION_SIGNAL,
	APPLICATION_WORKFLOW,
	ApplicationArgsSchema,
	type ApplicationEvent,
	ApplicationEventSchema,
	applicationWorkflowId,
} from "@/application";
import type { SignalResult, Temporal } from "@/client/temporal";

/**
 * The application workflow, as web drives it:
 *
 *   await workflows.application.signal(applicationId, { kind: "applied" });
 */
export class ApplicationWorkflow {
	constructor(private readonly temporal: Temporal) {}

	/**
	 * Tells the application's workflow what happened, starting it when no run is open. Safe to
	 * send again: the workflow ignores an event that changes nothing.
	 */
	async signal(applicationId: string, event: ApplicationEvent): Promise<SignalResult> {
		const args = ApplicationArgsSchema.parse({ applicationId });
		return this.temporal.signalWithStart({
			type: APPLICATION_WORKFLOW,
			id: applicationWorkflowId(args.applicationId),
			args: [args],
			signal: APPLICATION_SIGNAL,
			input: ApplicationEventSchema.parse(event),
		});
	}

	/**
	 * Ends the application's open run, if there is one: development's rewinds only, before what
	 * the run wrote is deleted (web/src/server/inspect.ts, web/src/server/assessments/rewind.ts).
	 * "not-running" when none is open.
	 */
	async terminate(applicationId: string, reason: string): Promise<"terminated" | "not-running"> {
		const args = ApplicationArgsSchema.parse({ applicationId });
		return this.temporal.terminate({ id: applicationWorkflowId(args.applicationId), reason });
	}
}
