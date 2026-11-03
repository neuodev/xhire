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

/**
 * What a run starts with: the application. A fresh run reads where it stands from D1, so any run
 * can be terminated, and the next signal picks it up from where it was.
 */
export const ApplicationArgsSchema = z.strictObject({ applicationId: z.uuid() });

export type ApplicationArgs = z.infer<typeof ApplicationArgsSchema>;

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
 * - resume: nothing happened; it only starts a run when none is open, which then picks up from D1.
 *   Sent after a run was terminated, as development's rewinds do once they have changed D1
 *   (web/src/server/inspect.ts).
 * - assessment-assigned: the candidate moves on to the job's assessment, once the screening
 *   interview is over; they are invited, and reminded to start it.
 * - assessment-opened: the candidate first opened the assessment, at openedAt; the reminders to
 *   submit it count from then.
 * - assessment-submitted: the candidate's repository was accepted; the stage's charge is held.
 * - technical-assigned: the candidate moves on to the technical interview, once their assessment is
 *   evaluated; its charge is held, its plan written, and they are invited.
 *
 *   signal "applied", payload {}
 *   signal "assessment-opened", payload { openedAt: 1761600000000 }
 */
const SCHEMAS = {
	applied: Nothing,
	"interview-ended": z.strictObject({
		interviewId: z.uuid(),
		reason: z.enum(INTERVIEW_END_REASONS),
	}),
	resume: Nothing,
	"assessment-assigned": Nothing,
	"assessment-opened": z.strictObject({ openedAt: z.number().int() }),
	"assessment-submitted": Nothing,
	"technical-assigned": Nothing,
};

/** A signal's name: "applied", "interview-ended", … */
export type ApplicationSignal = keyof typeof SCHEMAS;

/** What a signal carries: SignalPayload<"assessment-opened"> is { openedAt }; "applied"'s is {}. */
export type SignalPayload<S extends ApplicationSignal> = z.infer<(typeof SCHEMAS)[S]>;

/**
 * Each signal's payload schema, by its name (SCHEMAS, above, says what each carries). Typed by
 * signal, so the schema looked up for any one signal parses to that signal's payload, as the
 * workflow's handler and the client need:
 *   APPLICATION_SIGNALS["assessment-opened"].parse({ openedAt: 1 }) → { openedAt: 1 }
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
