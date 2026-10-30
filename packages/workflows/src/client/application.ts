import {
	APPLICATION_SIGNAL,
	APPLICATION_WORKFLOW,
	ApplicationArgsSchema,
	type ApplicationEvent,
	ApplicationEventSchema,
	applicationWorkflowId,
} from "@/application";
import type { HistoryEvent, SignalResult, Temporal } from "@/client/temporal";

/**
 * The engine's activity that assigns the assessment (engine/src/activities/assessment), scheduled
 * by the workflow task that accepted `assessment-assigned`.
 */
const ASSIGN_ACTIVITY = "assignAssessment";

/** Where a run accepted `assessment-assigned`: the run (null for the latest) and the task's completion event. */
export type AssessmentAssignment = { runId: string | null; eventId: string };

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
		return this.temporal.terminate({ id: workflowId(applicationId), reason });
	}

	/**
	 * Where the assessment was last assigned, searching the latest run, then each run it continued
	 * as new from; null when none did. Development's rewind only.
	 */
	async assessmentAssignment(applicationId: string): Promise<AssessmentAssignment | null> {
		return this.assignmentFrom(workflowId(applicationId), null);
	}

	/**
	 * Resets the workflow to `assignment`: a new run assigns the assessment and invites the
	 * candidate again, dropping the opening and submission since. Development's rewind only.
	 */
	async rewindTo(
		applicationId: string,
		{ assignment, reason }: { assignment: AssessmentAssignment; reason: string },
	): Promise<string> {
		return this.temporal.reset({
			id: workflowId(applicationId),
			runId: assignment.runId,
			eventId: assignment.eventId,
			reason,
		});
	}

	/** The run's last assignment, or else the one in the run it continued as new from. */
	private async assignmentFrom(
		id: string,
		runId: string | null,
	): Promise<AssessmentAssignment | null> {
		const events = await this.temporal.history({ id, runId });
		const assigned = events.flatMap(assignedBy).at(-1);
		if (assigned !== undefined) return { runId, eventId: assigned };
		const previous = events.at(0)?.workflowExecutionStartedEventAttributes?.continuedExecutionRunId;
		if (previous === undefined) return null;
		return this.assignmentFrom(id, previous);
	}
}

/**
 * The completion event of the task that scheduled the assignment; none for any other event:
 *   { activityType: { name: "assignAssessment" }, workflowTaskCompletedEventId: "12" } → ["12"]
 */
function assignedBy({ activityTaskScheduledEventAttributes: scheduled }: HistoryEvent): string[] {
	if (scheduled?.activityType.name !== ASSIGN_ACTIVITY) return [];
	return [scheduled.workflowTaskCompletedEventId];
}

/** The workflow's id for the application, checked to be a uuid first: application-0b6f…. */
function workflowId(applicationId: string): string {
	const args = ApplicationArgsSchema.parse({ applicationId });
	return applicationWorkflowId(args.applicationId);
}
