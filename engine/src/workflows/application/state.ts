import { defineSignal, log, setHandler } from "@temporalio/workflow";
import { INTERVIEW_END_REASONS } from "@xhire/common";
import type { ReminderType } from "@xhire/email";
import {
	APPLICATION_SIGNAL_NAMES,
	APPLICATION_SIGNALS,
	type ApplicationSignal,
	type SignalPayload,
} from "@xhire/workflows";
import { z } from "zod";

import type {
	ApplicationPhase,
	AssessmentIdle,
	AssessmentWork,
} from "@/workflows/application/phase";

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
 * An interview, screening or technical, as the workflow follows it, with the charge for the stage it
 * holds until the interview is over:
 *
 *   inviting    its charge is to hold, and its plan to write
 *   uninvited   no plan could be written; the charge was cancelled
 *   invited     the candidate may join until expiresAt
 *   settling    the agent ended it (reason); the end is to record, and the charge to settle
 *   cancelling  expiresAt passed first; the expiry is to record, and the charge to cancel
 *   completed   ended, the charge settled
 *   expired     expired, the charge cancelled
 */
const InterviewRunStateSchema = z.discriminatedUnion("status", [
	z.strictObject({ status: z.literal("inviting") }),
	z.strictObject({ status: z.literal("uninvited") }),
	z.strictObject({
		status: z.literal("invited"),
		id: z.uuid(),
		chargeId: z.uuid(),
		expiresAt: z.number().int(),
	}),
	z.strictObject({
		status: z.literal("settling"),
		id: z.uuid(),
		chargeId: z.uuid(),
		reason: z.enum(INTERVIEW_END_REASONS),
	}),
	z.strictObject({ status: z.literal("cancelling"), id: z.uuid(), chargeId: z.uuid() }),
	z.strictObject({
		status: z.literal("completed"),
		id: z.uuid(),
		reason: z.enum(INTERVIEW_END_REASONS),
	}),
	z.strictObject({ status: z.literal("expired"), id: z.uuid() }),
]);

export type InterviewRunState = z.infer<typeof InterviewRunStateSchema>;

/** What the candidate is reminded to do: the same values as the email's `ReminderType`. */
const ReminderTypeSchema = z.enum(["start", "submit"]) satisfies z.ZodType<ReminderType>;

/**
 * The candidate's assessment, as the workflow follows it, with the stage's charge held once they
 * submit:
 *
 *   inviting    assigned; inviting them and emailing the invitation
 *   invited     reminded by `type`, to start it until they open it, then to submit it, every
 *               REMINDER_INTERVAL_MS from `since` (assignedAt, then openedAt); `due` once a
 *               reminder is, and `dormant` once MAX_REMINDERS went unanswered, with none after
 *   holding     submitted; the receipt is to email, and the charge to hold
 *   archiving   the charge held; the repository is to archive
 *   evaluating  the charge held, and the repository archived; it is to evaluate
 *   evaluated   evaluated, the charge settled, or cancelled when nothing could be read
 */
const AssessmentRunStateSchema = z.discriminatedUnion("status", [
	z.strictObject({ status: z.literal("inviting") }),
	z.strictObject({
		status: z.literal("invited"),
		type: ReminderTypeSchema,
		since: z.number().int(),
		reminders: z.number().int().min(0),
		due: z.boolean(),
		dormant: z.boolean(),
	}),
	z.strictObject({ status: z.literal("holding") }),
	z.strictObject({ status: z.literal("archiving"), chargeId: z.uuid() }),
	z.strictObject({ status: z.literal("evaluating"), chargeId: z.uuid() }),
	z.strictObject({ status: z.literal("evaluated") }),
]);

export type AssessmentRunState = z.infer<typeof AssessmentRunStateSchema>;

/** An assessment the candidate is invited to, reminded until they submit it. */
type InvitedAssessment = Extract<AssessmentRunState, { status: "invited" }>;

/**
 * The one stage the application is at, and only what the run needs of it. The stages before it are
 * over and the run reads no more of them, so none of them is kept, and no impossible mix (a technical
 * interview with no assessment) can be written:
 *
 *   analysis    being screened
 *   screening   screened; `interview` follows the screening call, and stays once it is over
 *   assessment  moved on; `assessment` follows it, and stays once it is evaluated
 *   technical   moved on; `interview` follows the technical call, and stays once it is over
 *
 * Each name is also the phase (phase.ts). The ledger's stages (STAGES in @xhire/common) have longer
 * names of their own: candidate-analysis, screening-interview, and so on.
 */
const ApplicationStageSchema = z.discriminatedUnion("name", [
	z.strictObject({ name: z.literal("analysis") }),
	z.strictObject({ name: z.literal("screening"), interview: InterviewRunStateSchema }),
	z.strictObject({ name: z.literal("assessment"), assessment: AssessmentRunStateSchema }),
	z.strictObject({ name: z.literal("technical"), interview: InterviewRunStateSchema }),
]);

export type ApplicationStage = z.infer<typeof ApplicationStageSchema>;

/**
 * What a run hands the next at continue-as-new: plain data, no methods. Parsed when a run picks it
 * up, so a shape from an older build is refused rather than half read, and the run rebuilds from D1
 * instead (index.ts, `readStartingState`):
 *
 *   { applicationId, stage: { name: "analysis" } }    → as it is
 *   { applicationId, applied: true, screened: true }  → refused: not this shape
 */
export const ApplicationRunStateSchema = z.strictObject({
	applicationId: z.uuid(),
	stage: ApplicationStageSchema,
});

export type ApplicationRunState = z.infer<typeof ApplicationRunStateSchema>;

/** How the state applies each signal's payload, by the signal, saying whether it fit. */
type Handlers = { [S in ApplicationSignal]: (payload: SignalPayload<S>) => boolean };

/** The interview's statuses after which the candidate may move on to the assessment. */
const INTERVIEW_OVER: ReadonlySet<InterviewRunState["status"]> = new Set([
	"uninvited",
	"completed",
	"expired",
]);

/**
 * The sub-phase the assessment is in. Its status, except that an invited one waits until a reminder
 * is due, then reminds, or lapses once MAX_REMINDERS were sent, and waits for good once dormant:
 *   { due: false }               → invited
 *   { due: true, reminders: 2 }  → reminding
 *   { due: true, reminders: 3 }  → lapsing
 *   { dormant: true }            → dormant
 */
function determineAssessmentSub(assessment: AssessmentRunState): AssessmentWork | AssessmentIdle {
	if (assessment.status !== "invited") return assessment.status;
	if (assessment.dormant) return "dormant";
	if (!assessment.due) return "invited";
	if (assessment.reminders < MAX_REMINDERS) return "reminding";
	return "lapsing";
}

/**
 * What the application workflow knows. A signal's payload is checked against it and applied at
 * once, or rejected when it does not fit (`apply`); the main loop reacts to what changed. The
 * phase is worked out from it (`determinePhase`), never stored.
 *
 *   const state = ApplicationState.from({ applicationId, stage: { name: "analysis" } });
 *   state.markScreened();  // screening, inviting
 *   state.markInterviewInvited({ id, chargeId, expiresAt });
 *   state.apply("interview-ended", { interviewId: id, reason: "covered" });  // settling
 *   state.markInterviewClosed();  // completed
 *   state.apply("assessment-assigned", {});  // assessment, inviting
 *   continueAsNew({ applicationId, state: state.toObject() });
 */
export class ApplicationState {
	readonly applicationId: string;
	private current: ApplicationStage;

	private constructor(data: ApplicationRunState) {
		this.applicationId = data.applicationId;
		this.current = data.stage;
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
	 *   interview-ended { interviewId, reason }  → applied, if it fits
	 *   interview-ended { interviewId }          → dropped: not this signal's payload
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
		return { applicationId: this.applicationId, stage: this.current };
	}

	get stage(): ApplicationStage {
		return this.current;
	}

	/**
	 * The phase the application is in (phase.ts), worked out from its stage, never stored, so the two
	 * cannot disagree. A stage's name is the phase, and an interview's status its sub-phase:
	 *
	 *   analysis             → analysis, reading
	 *   screening, inviting  → screening, inviting
	 *   assessment, holding  → assessment, holding (determineAssessmentSub)
	 *   technical, invited   → technical, invited
	 */
	determinePhase(): ApplicationPhase {
		const stage = this.current;
		if (stage.name === "analysis") return { name: "analysis", sub: "reading" };
		if (stage.name === "assessment")
			return { name: "assessment", sub: determineAssessmentSub(stage.assessment) };
		return { name: stage.name, sub: stage.interview.status };
	}

	/** The interview of the stage the application is at; null at a stage with none. */
	get interview(): InterviewRunState | null {
		if (this.current.name === "screening") return this.current.interview;
		if (this.current.name === "technical") return this.current.interview;
		return null;
	}

	/** The assessment, while the application is at that stage; null otherwise. */
	get assessment(): AssessmentRunState | null {
		if (this.current.name === "assessment") return this.current.assessment;
		return null;
	}

	/**
	 * Applies what the signal says happened, with its payload, if it fits the state, and says
	 * whether it did. One that does not fit changes nothing. Each signal has its own method,
	 * saying when it fits, in a map by signal: a signal added to the workflow (@xhire/workflows)
	 * without one does not compile.
	 *
	 * `applied` and `resume` only start a run, which reads where the application stands from D1, so
	 * there is nothing left for them to change, and a repeat is harmless.
	 */
	apply<S extends ApplicationSignal>(signal: S, payload: SignalPayload<S>): boolean {
		const handlers: Handlers = {
			applied: () => true,
			"interview-ended": (ended) => this.applyInterviewEnded(ended),
			resume: () => true,
			"assessment-assigned": () => this.applyAssessmentAssigned(),
			"assessment-opened": (opened) => this.applyAssessmentOpened(opened),
			"assessment-submitted": () => this.applyAssessmentSubmitted(),
			"technical-assigned": () => this.applyTechnicalAssigned(),
		};
		const handler: Handlers[S] = handlers[signal];
		return handler(payload);
	}

	/**
	 * The agent ended the interview its id names: its charge is to settle. Rejected for an interview
	 * the candidate is not invited to, or one already ended or expired:
	 *   invited, its id, covered → settling, covered
	 *   invited, another id      → rejected
	 *   expired, its id          → rejected
	 */
	private applyInterviewEnded({ interviewId, reason }: SignalPayload<"interview-ended">): boolean {
		const interview = this.interview;
		if (interview?.status !== "invited" || interview.id !== interviewId) return false;
		this.replaceInterview({
			status: "settling",
			id: interview.id,
			chargeId: interview.chargeId,
			reason,
		});
		return true;
	}

	/**
	 * The candidate moves on to the assessment: they are to be invited. Rejected until the
	 * screening interview is over, and once assigned.
	 */
	private applyAssessmentAssigned(): boolean {
		if (this.current.name !== "screening") return false;
		if (!INTERVIEW_OVER.has(this.current.interview.status)) return false;
		this.current = { name: "assessment", assessment: { status: "inviting" } };
		return true;
	}

	/**
	 * The candidate opened the assessment: the reminders to submit it start from openedAt, unless
	 * they went dormant, which stops the reminders for good. Only the first opening counts.
	 */
	private applyAssessmentOpened({ openedAt }: SignalPayload<"assessment-opened">): boolean {
		const assessment = this.assessment;
		if (assessment?.status !== "invited" || assessment.type !== "start") return false;
		this.replaceAssessment({
			...assessment,
			type: "submit",
			since: openedAt,
			reminders: 0,
			due: false,
		});
		return true;
	}

	/** The candidate's repository was accepted: the charge is to hold. Only the first counts. */
	private applyAssessmentSubmitted(): boolean {
		if (this.assessment?.status !== "invited") return false;
		this.replaceAssessment({ status: "holding" });
		return true;
	}

	/**
	 * The candidate moves on to the technical interview: they are to be invited. Rejected until the
	 * assessment is evaluated, and once they moved on.
	 */
	private applyTechnicalAssigned(): boolean {
		if (this.assessment?.status !== "evaluated") return false;
		this.current = { name: "technical", interview: { status: "inviting" } };
		return true;
	}

	/** Screening has run and its results are saved: the candidate is to be invited. */
	markScreened(): void {
		this.current = { name: "screening", interview: { status: "inviting" } };
	}

	/** The candidate is invited to the stage's interview, its charge held, until expiresAt. */
	markInterviewInvited({
		id,
		chargeId,
		expiresAt,
	}: {
		id: string;
		chargeId: string;
		expiresAt: number;
	}): void {
		this.replaceInterview({ status: "invited", id, chargeId, expiresAt });
	}

	/** No plan could be written: the candidate is not invited, and the charge was cancelled. */
	markInterviewNotInvited(): void {
		this.replaceInterview({ status: "uninvited" });
	}

	/**
	 * When the run next has work of its own, in ms since the epoch: an interview's invitation
	 * running out, or the assessment's next reminder (2 sent → since + 3 × 2 days). Null when
	 * nothing waits on the clock.
	 */
	get deadline(): number | null {
		const interview = this.interview;
		if (interview?.status === "invited") return interview.expiresAt;
		const assessment = this.assessment;
		if (assessment?.status !== "invited" || assessment.due || assessment.dormant) return null;
		return assessment.since + (assessment.reminders + 1) * REMINDER_INTERVAL_MS;
	}

	/**
	 * The deadline passed: an interview's invitation ran out before it ended, its charge to
	 * cancel, or the assessment's next reminder is due.
	 */
	markDeadlinePassed(): void {
		const interview = this.interview;
		if (interview?.status === "invited") {
			this.replaceInterview({
				status: "cancelling",
				id: interview.id,
				chargeId: interview.chargeId,
			});
			return;
		}
		const assessment = this.assessment;
		if (assessment?.status === "invited" && !assessment.dormant)
			this.replaceAssessment({ ...assessment, due: true });
	}

	/**
	 * The interview's end is recorded and its charge settled, or its expiry recorded and its charge
	 * cancelled; any other stays as it is:
	 *   settling, covered → completed, covered
	 *   cancelling        → expired
	 */
	markInterviewClosed(): void {
		const interview = this.interview;
		if (interview?.status === "settling")
			this.replaceInterview({ status: "completed", id: interview.id, reason: interview.reason });
		if (interview?.status === "cancelling")
			this.replaceInterview({ status: "expired", id: interview.id });
	}

	/** The assessment is assigned at assignedAt: the candidate is reminded to start it from then. */
	markAssessmentInvited(assignedAt: number): void {
		if (this.assessment?.status !== "inviting") return;
		this.replaceAssessment({
			status: "invited",
			type: "start",
			since: assignedAt,
			reminders: 0,
			due: false,
			dormant: false,
		});
	}

	/**
	 * The reminder due, of this type, was sent. One of a type the candidate has since moved past, by
	 * opening the assessment while it was sent, changes nothing.
	 */
	markAssessmentReminded(type: ReminderType): void {
		const assessment = this.findAssessmentDue(type);
		if (assessment !== null)
			this.replaceAssessment({ ...assessment, reminders: assessment.reminders + 1, due: false });
	}

	/** The reminders of this type went unanswered: dormant, with no reminder after. */
	markAssessmentDormant(type: ReminderType): void {
		const assessment = this.findAssessmentDue(type);
		if (assessment !== null) this.replaceAssessment({ ...assessment, due: false, dormant: true });
	}

	/** The assessment's charge is held: the submitted repository is to archive. */
	markAssessmentCharged(chargeId: string): void {
		if (this.assessment?.status === "holding")
			this.replaceAssessment({ status: "archiving", chargeId });
	}

	/** The submitted repository is archived: it is to evaluate. */
	markAssessmentArchived(): void {
		const assessment = this.assessment;
		if (assessment?.status === "archiving")
			this.replaceAssessment({ status: "evaluating", chargeId: assessment.chargeId });
	}

	/** The submission is evaluated, and its charge settled or cancelled. */
	markAssessmentEvaluated(): void {
		if (this.assessment?.status === "evaluating") this.replaceAssessment({ status: "evaluated" });
	}

	/** The assessment, when a reminder of this type is due; null otherwise. */
	private findAssessmentDue(type: ReminderType): InvitedAssessment | null {
		const assessment = this.assessment;
		if (assessment?.status !== "invited" || !assessment.due || assessment.type !== type)
			return null;
		return assessment;
	}

	/** Replaces the interview of the stage the application is at; at a stage with none, nothing. */
	private replaceInterview(interview: InterviewRunState): void {
		const name = this.current.name;
		if (name === "screening" || name === "technical") this.current = { name, interview };
	}

	/** Replaces the assessment, at its stage, the only one that calls this. */
	private replaceAssessment(assessment: AssessmentRunState): void {
		this.current = { name: "assessment", assessment };
	}
}
