import type { JobId } from "@xhire/common";

import type { SignalResult, Temporal } from "@/client/temporal";
import {
	JOB_SIGNALS,
	JOB_WORKFLOW,
	JobArgsSchema,
	type JobSignal,
	type JobSignalPayload,
	jobWorkflowId,
} from "@/job";

/**
 * The job workflow, as web drives it:
 *
 *   await workflows.job.signal(jobId, "applied", { applicationId });
 */
export class JobWorkflow {
	constructor(private readonly temporal: Temporal) {}

	/**
	 * Tells the job's workflow what happened, on the event's own signal, with its payload, starting
	 * the workflow when no run is open. The payload is checked against the signal's schema before it
	 * is sent (JOB_SIGNALS). Safe to send again: a repeat changes nothing.
	 */
	async signal<S extends JobSignal>(
		jobId: JobId,
		signal: S,
		payload: JobSignalPayload<S>,
	): Promise<SignalResult> {
		const args = JobArgsSchema.parse({ jobId });
		return this.temporal.signalWithStart({
			type: JOB_WORKFLOW,
			id: jobWorkflowId(args.jobId),
			args: [args],
			signal,
			input: JOB_SIGNALS[signal].parse(payload),
		});
	}
}
