import { INTERVIEW_END_REASONS } from "@xhire/common";
import { z } from "zod";

/**
 * The workflow that carries an application from the moment the candidate applies to the
 * final interview: screening first, then the assessment, its review and the interview.
 *
 * It is a finite state machine. Everything outside reaches it with signalWithStart, each event
 * on its own signal (APPLICATION_SIGNALS), named for what happened, so Temporal's UI lists a
 * run's events by name: the first event starts the run, later ones go to the run already open.
 * Events can arrive twice (a retried request), so the workflow ignores one that changes nothing.
 */
export const APPLICATION_WORKFLOW = "application";

/** One run per application: application-0b6f2c9e-…. */
export function applicationWorkflowId(applicationId: string): string {
	return `${APPLICATION_WORKFLOW}-${applicationId}`;
}

/** What a run starts with: the application, which it reads everything else from. */
export const ApplicationArgsSchema = z.strictObject({ applicationId: z.uuid() });

export type ApplicationArgs = z.infer<typeof ApplicationArgsSchema>;

/**
 * The stages a fresh run can be started at by a `reset`, in order: candidate analysis, as the
 * candidate applied, screening them again; the screening interview, screening's results kept; the
 * assessment, once the screening interview is over, assigning it again; the technical interview,
 * once the assessment is evaluated, inviting them to it again.
 */
export const APPLICATION_RESETS = [
	"candidate-analysis",
	"screening-interview",
	"assessment",
	"technical-interview",
] as const;

export type ApplicationReset = (typeof APPLICATION_RESETS)[number];

/** A payload with nothing in it: the signal's name says all that happened. */
const Nothing = z.strictObject({});

/**
 * What can happen to the application, each on its own signal, by its name, and what its payload
 * carries, parsed by the workflow before it is applied, as a signal's input is whatever was sent.
 * The name is the event: the payload never says it again.
 *
 * - applied: the candidate applied; screening starts.
 * - interview-ended: our agent ended the interview it names, screening or technical, for this
 *   reason; its charge is settled. The agent sends it when it closes the call
 *   (agents/src/interview/tools.ts).
 * - reset: development's rewind (web/src/server/inspect.ts, web/src/server/assessments/rewind.ts,
 *   web/src/server/interviews/technical.ts), which first ends the run and deletes everything written
 *   from the stage on, then sends this to start a fresh run at the start of that stage (`to`). To
 *   "candidate-analysis": applied, the candidate is screened again; to "screening-interview":
 *   screened, they are invited to it afresh; to "assessment": interviewed, it is assigned and they
 *   are invited to it afresh; to "technical-interview": evaluated, they are invited to it afresh. A
 *   run that has done anything already rejects it.
 * - interview-reopened: development's rewind to after the invitation to the screening interview
 *   (web/src/server/inspect.ts): it keeps the interview and its plan, wipes what happened since
 *   the invitation (the calls, the answers, the stages after it), holds its charge again and
 *   opens the invitation afresh, then sends this to start a fresh run already invited to it, until
 *   expiresAt, no plan written again. A run that has done anything already rejects it.
 * - assessment-assigned: the candidate moves on to the job's assessment, once the screening
 *   interview is over; they are invited, and reminded to start it.
 * - assessment-opened: the candidate first opened the assessment, at openedAt; the reminders to
 *   submit it count from then.
 * - assessment-submitted: the candidate's repository was accepted; the stage's charge is held.
 * - technical-assigned: the candidate moves on to the technical interview, once their assessment is
 *   evaluated; its charge is held, its plan written, and they are invited.
 *
 *   signal "reset", payload { to: "screening-interview" }
 *   signal "applied", payload {}
 */
const SCHEMAS = {
	applied: Nothing,
	"interview-ended": z.strictObject({
		interviewId: z.uuid(),
		reason: z.enum(INTERVIEW_END_REASONS),
	}),
	reset: z.strictObject({ to: z.enum(APPLICATION_RESETS) }),
	"interview-reopened": z.strictObject({
		interviewId: z.uuid(),
		chargeId: z.uuid(),
		expiresAt: z.number().int(),
	}),
	"assessment-assigned": Nothing,
	"assessment-opened": z.strictObject({ openedAt: z.number().int() }),
	"assessment-submitted": Nothing,
	"technical-assigned": Nothing,
};

/** A signal's name: "applied", "interview-ended", … */
export type ApplicationSignal = keyof typeof SCHEMAS;

/** What a signal carries: SignalPayload<"reset"> is { to }; SignalPayload<"applied"> is {}. */
export type SignalPayload<S extends ApplicationSignal> = z.infer<(typeof SCHEMAS)[S]>;

/**
 * Each signal's payload schema, by its name (SCHEMAS, above, says what each carries). Typed by
 * signal, so the schema looked up for any one signal parses to that signal's payload, as the
 * workflow's handler and the client need:
 *   APPLICATION_SIGNALS["reset"].parse({ to: "assessment" }) → { to: "assessment" }
 */
export const APPLICATION_SIGNALS: {
	readonly [S in ApplicationSignal]: z.ZodType<SignalPayload<S>>;
} = SCHEMAS;

/** Every signal, by name, in the order APPLICATION_SIGNALS lists them. */
export const APPLICATION_SIGNAL_NAMES =
	Object.keys(APPLICATION_SIGNALS).filter(isApplicationSignal);

/** Whether a name is one of the application's signals. */
export function isApplicationSignal(name: string): name is ApplicationSignal {
	return Object.hasOwn(SCHEMAS, name);
}
