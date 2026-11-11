import { type ApplicationId, ApplicationIdSchema, InterviewIdSchema } from "@xhire/common";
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
export function applicationWorkflowId(applicationId: ApplicationId): string {
	return `${APPLICATION_WORKFLOW}-${applicationId}`;
}

/**
 * What a run starts with: the application. A fresh run reads where it stands from D1, so any run
 * can be terminated, and the next signal picks it up from where it was.
 */
export const ApplicationArgsSchema = z.strictObject({ applicationId: ApplicationIdSchema });

/** See ApplicationArgsSchema. */
export type ApplicationArgs = z.infer<typeof ApplicationArgsSchema>;

/** What an interview's run has left to do, screening or technical. */
const InterviewWorkSchema = z.enum([
	"inviting",
	"probing",
	"evaluating",
	"summarizing",
	"rendering",
	"cancelling",
]);

/** What an interview's run waits in, screening or technical. */
const InterviewIdleSchema = z.enum([
	"uninvited",
	"invited",
	"started",
	"evaluated",
	"abandoned",
	"completed",
	"dormant",
]);

/** What the assessment's run has left to do. */
const AssessmentWorkSchema = z.enum([
	"inviting",
	"reminding",
	"lapsing",
	"holding",
	"pulling",
	"evaluating",
	"summarizing",
]);

/** What the assessment's run waits in. */
const AssessmentIdleSchema = z.enum(["invited", "dormant", "submitted", "evaluated"]);

/** The phases with work to run. */
const ApplicationWorkPhaseSchema = z.discriminatedUnion("name", [
	z.strictObject({ name: z.literal("analysis"), sub: z.enum(["reading", "summarizing"]) }),
	z.strictObject({ name: z.literal("screening"), sub: InterviewWorkSchema }),
	z.strictObject({ name: z.literal("assessment"), sub: AssessmentWorkSchema }),
	z.strictObject({ name: z.literal("technical"), sub: InterviewWorkSchema }),
]);

/** See ApplicationWorkPhaseSchema. */
export type ApplicationWorkPhase = z.infer<typeof ApplicationWorkPhaseSchema>;

/**
 * The phases with nothing to do but wait for the next event: the run sleeps in them until a signal
 * arrives, or until the deadline its state sets (an invitation running out, a reminder). Each one the
 * run comes to rest in, it tells the job.
 */
export const ApplicationIdlePhaseSchema = z.discriminatedUnion("name", [
	z.strictObject({ name: z.literal("analysis"), sub: z.enum(["unread", "analyzed", "flagged"]) }),
	z.strictObject({ name: z.literal("screening"), sub: InterviewIdleSchema }),
	z.strictObject({ name: z.literal("assessment"), sub: AssessmentIdleSchema }),
	z.strictObject({ name: z.literal("technical"), sub: InterviewIdleSchema }),
]);

/** See ApplicationIdlePhaseSchema. */
export type ApplicationIdlePhase = z.infer<typeof ApplicationIdlePhaseSchema>;

/**
 * Where an application stands: a phase, the stage it is at, and a sub-phase within it, each one word.
 * Some sub-phases have work to run, and the rest wait for an event or the clock:
 *
 *   analysis    reading     work  reading their CV, LinkedIn and GitHub
 *               summarizing work  read and paid for; writing each source's summary for the recruiter
 *               unread      idle  the job's reads filled up as it was released; waiting, unpaid, to be released again
 *               analyzed    idle  read and paid for; waiting for the job to advance them
 *               flagged     idle  read and paid for, with an empty GitHub or LinkedIn; never advanced
 *
 *   screening   inviting    work  writing the plan and inviting, free: the charge is held at the join
 *   technical   uninvited   idle  no plan could be written, so the candidate was not invited
 *               invited     idle  no question yet; the candidate may join until the invitation runs out
 *               started     idle  the first question began, and it is not over
 *               probing     work  reading D1 and LiveKit, and deciding what comes next
 *               evaluating  work  it ended; asking Clef, saving the report, and settling the charge
 *               summarizing work  over, its charge resolved; writing its summary for the recruiter
 *               rendering   work  summarized; building its final video
 *               cancelling  work  they never reached a question in time; cancelling the charge
 *               evaluated   idle  over, with a report; the job moves them on from screening
 *               abandoned   idle  cut short, with a report; only a person moves them on
 *               completed   idle  over, with no report to judge them by
 *               dormant     idle  over, and not paid for
 *
 *   assessment  inviting    work  assigning it, and emailing the candidate
 *               invited     idle  the candidate may open and submit it
 *               reminding   work  a reminder is due; emailing it
 *               lapsing     work  the last reminder went unanswered; marking the submission dormant
 *               dormant     idle  no more reminders; the candidate may still submit
 *               pulling     work  they submitted; emailing their receipt, and archiving their repository
 *               submitted   idle  archived; waiting, free, for the job to release it
 *               holding     work  released; holding the charge
 *               evaluating  work  asking Clef about it, saving its report, and settling the charge
 *               summarizing work  evaluated; writing its summary for the recruiter
 *               evaluated   idle  the report is saved
 */
export const ApplicationPhaseSchema = z.union([
	ApplicationWorkPhaseSchema,
	ApplicationIdlePhaseSchema,
]);

/** See ApplicationPhaseSchema. */
export type ApplicationPhase = z.infer<typeof ApplicationPhaseSchema>;

/** A payload with nothing in it: the signal's name says all that happened. */
const Nothing = z.strictObject({});

/**
 * What can happen to the application, each on its own signal, by its name, and what its payload
 * carries, parsed by the workflow before it is applied, as a signal's input is whatever was sent.
 * The name is the event: the payload never says it again.
 *
 * - applied: the job released the application to be read; it starts the run, reads one left unread, and
 *   makes one at rest tell the job again where it stands, for a job's fresh run that has only read D1.
 * - advance: the candidate moves on to the next stage, from the phase named: the sender says where it
 *   saw them, so an advance sent twice, or overtaken by anything else, finds them elsewhere and changes
 *   nothing:
 *     analysis, analyzed                                            → screening, inviting
 *     screening, evaluated, abandoned, completed, dormant, uninvited → assessment, inviting
 *     assessment, submitted                                         → assessment, holding: released
 *     assessment, evaluated                                         → technical, inviting
 * - interview-changed: look at the interview it names now. It carries no state, as D1 and LiveKit say
 *   what happened, so losing one costs a delay and nothing else
 *   (docs/interview/lifecycle/probe.md). Web sends it at each join, and the agent after it ends the
 *   interview and as its session closes.
 * - resume: nothing happened; it only starts a run when none is open, which then picks up from D1.
 *   Sent after a run was terminated, as development's rewinds do once they have changed D1
 *   (web/src/server/inspect.ts).
 * - assessment-opened: the candidate first opened the assessment, at openedAt; the reminders to
 *   submit it count from then.
 * - assessment-submitted: the candidate's repository was accepted; it is archived, and waits for the job.
 *
 *   signal "applied", payload {}
 *   signal "advance", payload { from: { name: "screening", sub: "evaluated" } }
 *   signal "assessment-opened", payload { openedAt: 1761600000000 }
 */
const SCHEMAS = {
	applied: Nothing,
	advance: z.strictObject({ from: ApplicationIdlePhaseSchema }),
	"interview-changed": z.strictObject({ interviewId: InterviewIdSchema }),
	resume: Nothing,
	"assessment-opened": z.strictObject({ openedAt: z.number().int() }),
	"assessment-submitted": Nothing,
};

/** A signal's name: "applied", "interview-changed", … */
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
