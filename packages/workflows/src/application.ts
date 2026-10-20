import { INTERVIEW_END_REASONS } from "@xhire/common";
import { z } from "zod";

/**
 * The workflow that carries an application from the moment the candidate applies to the
 * final interview: screening first, then the assessment, its review and the interview.
 *
 * It is a finite state machine. Everything outside reaches it with signalWithStart on
 * APPLICATION_SIGNAL: the first event starts the run, later ones go to the run already open.
 * Events can arrive twice (a retried request), so the workflow ignores one that changes
 * nothing.
 */
export const APPLICATION_WORKFLOW = "application";

/** One run per application: application-0b6f2c9e-…. */
export function applicationWorkflowId(applicationId: string): string {
	return `${APPLICATION_WORKFLOW}-${applicationId}`;
}

/** What a run starts with: the application, which it reads everything else from. */
export const ApplicationArgsSchema = z.strictObject({ applicationId: z.uuid() });

export type ApplicationArgs = z.infer<typeof ApplicationArgsSchema>;

/** The one signal every event travels on. */
export const APPLICATION_SIGNAL = "application-event";

/**
 * What happened to the application, one kind per event:
 * - applied: the candidate applied; screening starts.
 * - interview-ended: our agent ended the screening interview, for this reason; its charge is
 *   settled. The agent sends it when it closes the call (agents/src/interview/tools.ts).
 * - rescreen: screen the application again, once it has been screened: its CV, LinkedIn and
 *   GitHub read and judged anew, the reports replaced. Nothing else is redone: the interview,
 *   if any, stays as it is, and the stage is not charged twice. Sent from development's command
 *   palette (web/src/server/inspect.ts).
 */
export const ApplicationEventSchema = z.discriminatedUnion("kind", [
	z.strictObject({ kind: z.literal("applied") }),
	z.strictObject({ kind: z.literal("rescreen") }),
	z.strictObject({
		kind: z.literal("interview-ended"),
		interviewId: z.uuid(),
		reason: z.enum(INTERVIEW_END_REASONS),
	}),
]);

export type ApplicationEvent = z.infer<typeof ApplicationEventSchema>;
