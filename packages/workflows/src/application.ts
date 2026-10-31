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
 * The stages a fresh run can be started at by a `reset`, in order: candidate analysis, as the
 * candidate applied, screening them again; the screening interview (not the technical one, which
 * comes later), screening's results kept; the assessment, once the screening interview is over,
 * assigning it again.
 */
export const APPLICATION_RESETS = [
	"candidate-analysis",
	"screening-interview",
	"assessment",
] as const;

export type ApplicationReset = (typeof APPLICATION_RESETS)[number];

/**
 * What happened to the application, one kind per event:
 * - applied: the candidate applied; screening starts.
 * - interview-ended: our agent ended the screening interview, for this reason; its charge is
 *   settled. The agent sends it when it closes the call (agents/src/interview/tools.ts).
 * - reset: development's rewind (web/src/server/inspect.ts, web/src/server/assessments/rewind.ts),
 *   which first ends the run and deletes everything written from the stage on, then sends this to
 *   start a fresh run at the start of that stage (`to`). To "candidate-analysis": applied, the
 *   candidate is screened again; to "screening-interview": screened, they are invited to it
 *   afresh; to "assessment": interviewed, it is assigned and they are invited to it afresh. A run
 *   that has done anything already rejects it.
 * - interview-reopened: development's other rewind to the screening interview, after its plan
 *   (web/src/server/inspect.ts): it keeps the interview and its plan, wipes what happened since
 *   the invitation (the calls, the answers, the stages after it), holds its charge again and
 *   opens the invitation afresh, then sends this to start a fresh run already invited to it, until
 *   expiresAt, no plan written again. A run that has done anything already rejects it.
 * - assessment-assigned: the candidate moves on to the job's assessment, once the screening
 *   interview is over; they are invited, and reminded to start it.
 * - assessment-opened: the candidate first opened the assessment, at openedAt; the reminders to
 *   submit it count from then.
 * - assessment-submitted: the candidate's repository was accepted; the stage's charge is held.
 */
export const ApplicationEventSchema = z.discriminatedUnion("kind", [
	z.strictObject({ kind: z.literal("applied") }),
	z.strictObject({
		kind: z.literal("interview-ended"),
		interviewId: z.uuid(),
		reason: z.enum(INTERVIEW_END_REASONS),
	}),
	z.strictObject({ kind: z.literal("reset"), to: z.enum(APPLICATION_RESETS) }),
	z.strictObject({
		kind: z.literal("interview-reopened"),
		interviewId: z.uuid(),
		chargeId: z.uuid(),
		expiresAt: z.number().int(),
	}),
	z.strictObject({ kind: z.literal("assessment-assigned") }),
	z.strictObject({ kind: z.literal("assessment-opened"), openedAt: z.number().int() }),
	z.strictObject({ kind: z.literal("assessment-submitted") }),
]);

export type ApplicationEvent = z.infer<typeof ApplicationEventSchema>;
