import { defineSignal, log, setHandler } from "@temporalio/workflow";
import {
	type ApplicationId,
	ApplicationIdSchema,
	INTERVIEW_END_REASONS,
	InterviewIdSchema,
	type JobId,
	JobIdSchema,
	TransactionIdSchema,
} from "@xhire/common";
import type { InterviewRest } from "@xhire/db/schemas";
import type { ReminderType } from "@xhire/email";
import {
	APPLICATION_SIGNAL_NAMES,
	APPLICATION_SIGNALS,
	type ApplicationIdlePhase,
	ApplicationIdlePhaseSchema,
	type ApplicationPhase,
	type ApplicationSignal,
	type SignalPayload,
} from "@xhire/workflows";
import { produce } from "immer";
import { z } from "zod";

import { isSamePhase } from "@/workflows/application/phase";
import {
	ON_SIGNAL,
	ON_STEP,
	type SignalTransitions,
	type Step,
	type StepPayloads,
	type StepTransitions,
} from "@/workflows/application/transitions";

/** How many reminders of each type the candidate gets before they are marked dormant. */
export const MAX_REMINDERS = 3;

/** A day, in ms. */
export const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * How far apart the reminders are, in ms: 2 × 86,400,000 = 172,800,000. From assignedAt, they go
 * on days 2, 4 and 6, and the candidate is dormant on day 8.
 */
export const REMINDER_INTERVAL_MS = 2 * DAY_MS;

/**
 * What the run keeps of an interview not over: only what sets its next look, as everything else comes
 * from each probe (docs/interview/lifecycle/plan.md).
 */
const LiveInterviewFields = {
	/** The interview. */
	id: InterviewIdSchema,
	/** The invitation's reminders sent so far. */
	reminderCount: z.number().int().min(0),
	/** The follow-ups sent since they were last found gone. */
	followUpCount: z.number().int().min(0),
	/** When to look next, in ms since the epoch. */
	lookAt: z.number().int(),
	/** A look is due now: `lookAt` passed, or something said to look. */
	due: z.boolean(),
	/** Something said to look during a look, which may have missed it, so another follows. */
	again: z.boolean(),
	/** When the room first could not be read, in ms since the epoch; null while it can. */
	unknownSince: z.number().int().nullable(),
};

/** Where an interview rests once it is evaluated and its video built (determineInterviewRest). */
const INTERVIEW_RESTS = [
	"evaluated",
	"abandoned",
	"completed",
] as const satisfies readonly InterviewRest[];

/**
 * An interview, screening or technical, as the workflow follows it. Its charge is held when the
 * candidate joins, so the workflow keeps no id for it, and finds the charge in D1 when it is time to
 * resolve it (docs/interview/screening/evaluation.md, docs/interview/technical/evaluation.md):
 *
 *   inviting    its plan is to write
 *   uninvited   no plan could be written
 *   invited     no question yet; looked at when `lookAt` passes, or when something says to
 *   started     the first question began, as the last look found; looked at as `invited` is
 *   evaluating  it ended (reason) at `since`; the end is to record, it is to evaluate, and the charge to
 *               resolve
 *   summarizing evaluated, the charge resolved; its summary is to write, then its video to build
 *   rendering   summarized; its final video is to build, then it rests at `rest`
 *   cancelling  they never reached a question in time; any charge the join held is to cancel
 *   evaluated   a report, and it ended as it should: the job moves them on from screening
 *   abandoned   a report, and it was cut short: only a person moves them on
 *   completed   ended, with nothing to judge them by
 *   dormant     never reached a question, the charge cancelled
 */
const InterviewRunStateSchema = z.discriminatedUnion("status", [
	z.strictObject({ status: z.literal("inviting") }),
	z.strictObject({ status: z.literal("uninvited") }),
	z.strictObject({ status: z.literal("invited"), ...LiveInterviewFields }),
	z.strictObject({ status: z.literal("started"), ...LiveInterviewFields }),
	z.strictObject({
		status: z.literal("evaluating"),
		id: InterviewIdSchema,
		reason: z.enum(INTERVIEW_END_REASONS),
		since: z.number().int(),
	}),
	z.strictObject({ status: z.literal("cancelling"), id: InterviewIdSchema }),
	z.strictObject({
		status: z.literal("summarizing"),
		id: InterviewIdSchema,
		reason: z.enum(INTERVIEW_END_REASONS),
		rest: z.enum(INTERVIEW_RESTS),
	}),
	z.strictObject({
		status: z.literal("rendering"),
		id: InterviewIdSchema,
		reason: z.enum(INTERVIEW_END_REASONS),
		rest: z.enum(INTERVIEW_RESTS),
	}),
	z.strictObject({
		status: z.literal("evaluated"),
		id: InterviewIdSchema,
		reason: z.enum(INTERVIEW_END_REASONS),
	}),
	z.strictObject({
		status: z.literal("abandoned"),
		id: InterviewIdSchema,
		reason: z.enum(INTERVIEW_END_REASONS),
	}),
	z.strictObject({
		status: z.literal("completed"),
		id: InterviewIdSchema,
		reason: z.enum(INTERVIEW_END_REASONS),
	}),
	z.strictObject({ status: z.literal("dormant"), id: InterviewIdSchema }),
]);

/** See InterviewRunStateSchema. */
export type InterviewRunState = z.infer<typeof InterviewRunStateSchema>;

/** An interview not over, which the run looks at. */
export type LiveInterview = Extract<InterviewRunState, { status: "invited" | "started" }>;

/**
 * Whether the interview is not over, so the run still looks at it:
 *   invited, started  → true
 *   anything else     → false
 */
export function isLiveInterview(interview: InterviewRunState): interview is LiveInterview {
	return interview.status === "invited" || interview.status === "started";
}

/** What the candidate is reminded to do: the same values as the email's `ReminderType`. */
const ReminderTypeSchema = z.enum(["start", "submit"]) satisfies z.ZodType<ReminderType>;

/**
 * The candidate's assessment, as the workflow follows it, with the stage's charge held once the job
 * releases their submission:
 *
 *   inviting    assigned; inviting them and emailing the invitation
 *   invited     reminded by `type`, to start it until they open it, then to submit it, every
 *               REMINDER_INTERVAL_MS from `since` (assignedAt, then openedAt); `due` once a
 *               reminder is, and `dormant` once MAX_REMINDERS went unanswered, with none after
 *   pulling     submitted; the receipt is to email, and the repository to pull into our archive
 *   submitted   archived; it waits, free, for the job to release it
 *   holding     released; the charge is to hold
 *   evaluating  the charge held; it is to evaluate
 *   summarizing evaluated; its summary is to write
 *   evaluated   evaluated, the charge settled, or cancelled when nothing could be read
 */
const AssessmentRunStateSchema = z.discriminatedUnion("status", [
	z.strictObject({ status: z.literal("inviting") }),
	z.strictObject({
		status: z.literal("invited"),
		type: ReminderTypeSchema,
		since: z.number().int(),
		reminderCount: z.number().int().min(0),
		due: z.boolean(),
		dormant: z.boolean(),
	}),
	z.strictObject({ status: z.literal("pulling") }),
	z.strictObject({ status: z.literal("submitted") }),
	z.strictObject({ status: z.literal("holding") }),
	z.strictObject({ status: z.literal("evaluating"), chargeId: TransactionIdSchema }),
	z.strictObject({ status: z.literal("summarizing") }),
	z.strictObject({ status: z.literal("evaluated") }),
]);

/** See AssessmentRunStateSchema. */
export type AssessmentRunState = z.infer<typeof AssessmentRunStateSchema>;

/** Where analysis rests once its summaries are written: advanced by the job, or flagged and kept. */
const ANALYSIS_RESTS = ["analyzed", "flagged"] as const;

/**
 * Analysis, as the workflow follows it:
 *
 *   reading      its sources are to read, and it to pay for
 *   summarizing  read and paid for; each source's summary is to write, then it rests at `rest`
 *   analyzed     waiting for the job to advance them
 *   flagged      staying there, their score having raised a flag
 *   unread       the job's reads filled up as it was released; waiting to be released again
 */
const AnalysisStageStateSchema = z.discriminatedUnion("status", [
	z.strictObject({
		name: z.literal("analysis"),
		status: z.enum(["reading", "unread", ...ANALYSIS_RESTS]),
	}),
	z.strictObject({
		name: z.literal("analysis"),
		status: z.literal("summarizing"),
		rest: z.enum(ANALYSIS_RESTS),
	}),
]);

/**
 * The one stage the application is at, and only what the run needs of it. The stages before it are
 * over and the run reads no more of them, so none of them is kept, and no impossible mix (a technical
 * interview with no assessment) can be written:
 *
 *   analysis    `status` follows it (AnalysisStageStateSchema)
 *   screening   advanced; `interview` follows the screening call, and stays once it is over
 *   assessment  moved on; `assessment` follows it, and stays once it is evaluated
 *   technical   moved on; `interview` follows the technical call, and stays once it is over
 *
 * Each name is one of STAGES (@xhire/common), and also the phase.
 */
const ApplicationStageStateSchema = z.discriminatedUnion("name", [
	AnalysisStageStateSchema,
	z.strictObject({ name: z.literal("screening"), interview: InterviewRunStateSchema }),
	z.strictObject({ name: z.literal("assessment"), assessment: AssessmentRunStateSchema }),
	z.strictObject({ name: z.literal("technical"), interview: InterviewRunStateSchema }),
]);

/** See ApplicationStageStateSchema. */
export type ApplicationStageState = z.infer<typeof ApplicationStageStateSchema>;

/**
 * What a run hands the next at continue-as-new: plain data, no methods. Parsed when a run picks it
 * up, so a shape from an older build is refused rather than half read, and the run rebuilds from D1
 * instead (index.ts, `readStartingState`):
 *
 *   { applicationId, jobId, stage: { name: "analysis", status: "reading" }, lastReportedPhase: null }  → as it is
 *   { applicationId, applied: true, screened: true }  → refused: not this shape
 *
 * `lastReportedPhase` is the last idle phase the job was told of. A fresh run starts with none, so it tells the
 * job again, which changes nothing there.
 */
export const ApplicationRunStateSchema = z.strictObject({
	applicationId: ApplicationIdSchema,
	jobId: JobIdSchema,
	stage: ApplicationStageStateSchema,
	lastReportedPhase: ApplicationIdlePhaseSchema.nullable(),
});

/** See ApplicationRunStateSchema. */
export type ApplicationRunState = z.infer<typeof ApplicationRunStateSchema>;

/** The assessment phase's sub-phases. */
type AssessmentSub = Extract<ApplicationPhase, { name: "assessment" }>["sub"];

/**
 * The sub-phase the assessment is in. Its status, except that an invited one waits until a reminder
 * is due, then reminds, or lapses once MAX_REMINDERS were sent, and waits for good once dormant:
 *   { due: false }               → invited
 *   { due: true, reminderCount: 2 }  → reminding
 *   { due: true, reminderCount: 3 }  → lapsing
 *   { dormant: true }                → dormant
 */
function determineAssessmentSub(assessment: AssessmentRunState): AssessmentSub {
	if (assessment.status !== "invited") return assessment.status;
	if (assessment.dormant) return "dormant";
	if (!assessment.due) return "invited";
	if (assessment.reminderCount < MAX_REMINDERS) return "reminding";
	return "lapsing";
}

/**
 * The sub-phase the interview is in. Its status, except that one not over is probing while a look is
 * due:
 *   invited, not due  → invited
 *   started, due      → probing
 *   evaluating        → evaluating
 */
function determineInterviewSub<I extends InterviewRunState>(interview: I): "probing" | I["status"] {
	if (isLiveInterview(interview) && interview.due) return "probing";
	return interview.status;
}

/**
 * What the application workflow knows. It changes in one place, by the tables in transitions.ts: what
 * the outside world says happened (`apply`), or what the run has just done (`record`). The phase is
 * worked out from it (`determinePhase`), never stored.
 *
 *   const state = ApplicationState.from({ applicationId, jobId, stage, lastReportedPhase: null });
 *   state.record("analyzed", {});  // analysis, summarizing, rest analyzed
 *   state.record("analysis-summarized", {});  // analysis, analyzed
 *   state.apply("advance", { from: { name: "analysis", sub: "analyzed" } });  // screening, inviting
 *   state.record("interview-invited", { id, lookAt });  // screening, invited
 *   state.recordPhaseReported({ name: "screening", sub: "invited" });  // the job knows
 *   state.apply("interview-changed", { interviewId: id });  // probing
 *   state.record("interview-ended", { reason: "covered", endedAt });  // evaluating
 *   state.record("interview-evaluated", { rest: "evaluated" });  // summarizing
 *   state.record("interview-summarized", {});  // rendering
 *   state.record("interview-rendered", {});  // evaluated
 *   state.apply("advance", { from: { name: "screening", sub: "evaluated" } });  // assessment, inviting
 *   continueAsNew({ applicationId, state: state.toObject() });
 */
export class ApplicationState {
	/** What the run knows, as plain data: changed only by `move`. */
	private data: ApplicationRunState;

	/** Wraps the plain data; a run makes one with `from`. */
	private constructor(data: ApplicationRunState) {
		this.data = data;
	}

	/** The live state around a run's plain data: rebuilt from D1, or handed on by the last run. */
	static from(data: ApplicationRunState): ApplicationState {
		return new ApplicationState(data);
	}

	/**
	 * Listens for the outside world's events, each on its own signal (APPLICATION_SIGNALS), named
	 * for what happened so Temporal's UI lists it, and applies them to the state; returns the
	 * state, so a run makes it and listens in one line:
	 *   const state = ApplicationState.from(starting).listen();
	 * Only a workflow listens: it is Temporal's setHandler, which needs a running workflow.
	 */
	listen(): this {
		for (const signal of APPLICATION_SIGNAL_NAMES) this.listenTo(signal);
		return this;
	}

	/**
	 * Applies what the signal says happened when its payload is the signal's and fits the state,
	 * and logs and drops it otherwise. The payload is whatever the sender sent, so it is parsed
	 * against the signal's schema first, never trusted:
	 *   interview-changed { interviewId }        → applied, if it fits
	 *   interview-changed { }                    → dropped: not this signal's payload
	 *   assessment-submitted {} a second time    → dropped: it changes nothing
	 */
	private listenTo<S extends ApplicationSignal>(signal: S): void {
		setHandler(defineSignal<[unknown]>(signal), (input) => {
			const payload = APPLICATION_SIGNALS[signal].safeParse(input);
			if (!payload.success) {
				log.warn("Rejected a payload that is not its signal's", { signal, input });
				return;
			}
			const applied = this.apply(signal, payload.data);
			if (!applied)
				log.info("Rejected an event that does not fit the application's state", {
					signal,
					payload: payload.data,
					state: this.toObject(),
				});
		});
	}

	/** The plain data to hand the next run. */
	toObject(): ApplicationRunState {
		return this.data;
	}

	/** The application the run carries. */
	get applicationId(): ApplicationId {
		return this.data.applicationId;
	}

	/** The job it applied to. */
	get jobId(): JobId {
		return this.data.jobId;
	}

	/** The stage it is at, and what the run follows of it. */
	get stage(): ApplicationStageState {
		return this.data.stage;
	}

	/**
	 * Whether the job was last told of this phase. A reminder sent comes back to the phase it left, so
	 * the job, which knows it, is not told again:
	 *   reported assessment, invited; assessment, invited  → true
	 *   reported screening, invited;  screening, evaluated → false
	 *   reported nothing;             screening, invited   → false
	 */
	hasReported(phase: ApplicationIdlePhase): boolean {
		return this.data.lastReportedPhase !== null && isSamePhase(this.data.lastReportedPhase, phase);
	}

	/** The job was told the application came to rest in this phase. */
	recordPhaseReported(phase: ApplicationIdlePhase): void {
		this.move((data) => {
			data.lastReportedPhase = phase;
			return true;
		});
	}

	/**
	 * The phase the application is in (ApplicationPhaseSchema in @xhire/workflows), worked out from its
	 * stage, never stored, so the two cannot disagree. A stage's name is the phase, and its sub-phase
	 * comes from how it stands:
	 *
	 *   analysis, reading          → analysis, reading
	 *   screening, inviting        → screening, inviting (determineInterviewSub)
	 *   assessment, submitted      → assessment, submitted (determineAssessmentSub)
	 *   technical, invited, due    → technical, probing
	 */
	determinePhase(): ApplicationPhase {
		const stage = this.data.stage;
		if (stage.name === "analysis") return { name: "analysis", sub: stage.status };
		if (stage.name === "assessment")
			return { name: "assessment", sub: determineAssessmentSub(stage.assessment) };
		if (stage.name === "screening")
			return { name: "screening", sub: determineInterviewSub(stage.interview) };
		return { name: "technical", sub: determineInterviewSub(stage.interview) };
	}

	/** The interview of the stage the application is at; null at a stage with none. */
	get interview(): InterviewRunState | null {
		const stage = this.data.stage;
		if (stage.name === "screening" || stage.name === "technical") return stage.interview;
		return null;
	}

	/** The assessment, while the application is at that stage; null otherwise. */
	get assessment(): AssessmentRunState | null {
		const stage = this.data.stage;
		if (stage.name === "assessment") return stage.assessment;
		return null;
	}

	/**
	 * Applies what the signal says happened, with its payload, by its row in ON_SIGNAL, and says
	 * whether it fit. One that does not fit changes nothing.
	 */
	apply<S extends ApplicationSignal>(signal: S, payload: SignalPayload<S>): boolean {
		const transition: SignalTransitions[S] = ON_SIGNAL[signal];
		return this.move((data) => transition(data, payload));
	}

	/**
	 * Records a step the run has just done, with its payload, by its row in ON_STEP. One that no
	 * longer fits changes nothing: a reminder sent as the candidate opened the assessment.
	 */
	record<S extends Step>(step: S, payload: StepPayloads[S]): void {
		const transition: StepTransitions[S] = ON_STEP[step];
		this.move((data) => transition(data, payload));
	}

	/**
	 * The one place the state changes: the change edits a draft, Immer makes the new state of it, and
	 * this says whether it fit. One that does not fit edits nothing, so the state stays as it was.
	 */
	private move(change: (data: ApplicationRunState) => boolean): boolean {
		let fit = false;
		this.data = produce(this.data, (draft) => {
			fit = change(draft);
		});
		return fit;
	}

	/**
	 * When the run next has work of its own, in ms since the epoch: an interview's next look, or the
	 * assessment's next reminder (2 sent → since + 3 × 2 days). Null when nothing waits on the clock.
	 */
	get deadline(): number | null {
		const interview = this.interview;
		if (interview !== null && isLiveInterview(interview)) return interview.lookAt;
		const assessment = this.assessment;
		if (assessment?.status !== "invited" || assessment.due || assessment.dormant) return null;
		return assessment.since + (assessment.reminderCount + 1) * REMINDER_INTERVAL_MS;
	}
}
