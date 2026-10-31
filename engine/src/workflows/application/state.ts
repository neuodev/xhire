import type { InterviewEndReason } from "@xhire/common";
import type { ReminderLine } from "@xhire/email";
import type { ApplicationEvent, ApplicationReset } from "@xhire/workflows";

/** How many reminders the candidate gets on each line before they are marked dormant. */
export const MAX_REMINDERS = 3;

/** A day, in ms. */
export const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * How far apart the reminders are, in ms: 2 × 86,400,000 = 172,800,000. From assignedAt, they go
 * on days 2, 4 and 6, and the candidate is dormant on day 8.
 */
export const REMINDER_INTERVAL_MS = 2 * DAY_MS;

/**
 * The screening interview, as the workflow follows it, with the charge for the stage it holds
 * until the interview is over:
 *
 *   not-invited  no plan could be written; the charge was cancelled
 *   invited      the candidate may join until expiresAt
 *   ending       the agent ended it (reason); the charge is to settle
 *   expiring     expiresAt passed first; the charge is to cancel
 *   completed    ended, the charge settled
 *   expired      expired, the charge cancelled
 */
export type InterviewRunState =
	| { status: "not-invited" }
	| { status: "invited"; id: string; chargeId: string; expiresAt: number }
	| { status: "ending"; id: string; chargeId: string; reason: InterviewEndReason }
	| { status: "expiring"; id: string; chargeId: string }
	| { status: "completed"; id: string; reason: InterviewEndReason }
	| { status: "expired"; id: string };

/**
 * The candidate's assessment, as the workflow follows it, with the stage's charge held once they
 * submit:
 *
 *   inviting   assigned; inviting them and emailing the invitation
 *   invited    reminded on `line`, to start it until they open it, then to submit it, every
 *              REMINDER_INTERVAL_MS from `since` (assignedAt, then openedAt); `due` once a
 *              reminder is, and `dormant` once MAX_REMINDERS went unanswered, with none after
 *   holding    submitted; the receipt is to email, and the charge to hold
 *   archiving   the charge held; the repository is to archive
 *   evaluating  the charge held, and the repository archived; it is to evaluate
 *   evaluated   evaluated, the charge settled, or cancelled when nothing could be read
 */
export type AssessmentRunState =
	| { status: "inviting" }
	| {
			status: "invited";
			line: ReminderLine;
			since: number;
			reminders: number;
			due: boolean;
			dormant: boolean;
	  }
	| { status: "holding" }
	| { status: "archiving"; chargeId: string }
	| { status: "evaluating"; chargeId: string }
	| { status: "evaluated" };

/** An assessment the candidate is invited to, reminded until they submit it. */
type InvitedAssessment = Extract<AssessmentRunState, { status: "invited" }>;

/** The interview's statuses after which the candidate may move on to the assessment. */
const INTERVIEW_OVER: ReadonlySet<InterviewRunState["status"]> = new Set([
	"not-invited",
	"completed",
	"expired",
]);

/**
 * What a run hands the next at continue-as-new: plain data, no methods, rebuilt into an
 * ApplicationState with `ApplicationState.from`.
 */
export type ApplicationRunState = {
	applicationId: string;
	/** Whether the candidate has applied; the `applied` event sets it. */
	applied: boolean;
	/** Whether screening has run and its results are saved. */
	screened: boolean;
	/**
	 * The screening interview; null until the candidate is invited. Absent in a run handed on
	 * by a build from before interviews, which reads as null.
	 */
	interview?: InterviewRunState | null;
	/**
	 * The assessment; null until it is assigned. Absent in a run handed on by a build
	 * from before assessments, which reads as null.
	 */
	assessment?: AssessmentRunState | null;
};

/** An event's kind: "applied", "interview-ended", "reset", "assessment-assigned", … */
type EventKind = ApplicationEvent["kind"];

/** The event of one kind: EventOf<"reset"> is { kind: "reset", to }. */
type EventOf<K extends EventKind> = Extract<ApplicationEvent, { kind: K }>;

/** How the state applies each kind of event, saying whether it fit. */
type Handlers = { [K in EventKind]: (event: EventOf<K>) => boolean };

/** Applies the event with the handler for its kind. */
function handle<K extends EventKind>(handlers: Handlers, event: EventOf<K>): boolean {
	const handler: (event: EventOf<K>) => boolean = handlers[event.kind];
	return handler(event);
}

/** The part of the state a reset sets: where the application stands. */
type Start = Pick<
	Required<ApplicationRunState>,
	"applied" | "screened" | "interview" | "assessment"
>;

/**
 * The state at the start of each stage a reset starts a fresh run at (APPLICATION_RESETS), so the
 * phase follows from it (phase.ts):
 *   candidate-analysis    applied, not screened              → screening
 *   screening-interview   applied, screened, not invited     → inviting
 *   assessment            screened, interview over, assigned → inviting-to-assessment
 * A reset carries no interview to name, so the assessment's start has it only over: not-invited,
 * the one status over without an id. The run reads no more of it once the assessment is
 * assigned, and D1 keeps the interview as it was.
 */
const RESETS: Record<ApplicationReset, Start> = {
	"candidate-analysis": { applied: true, screened: false, interview: null, assessment: null },
	"screening-interview": { applied: true, screened: true, interview: null, assessment: null },
	assessment: {
		applied: true,
		screened: true,
		interview: { status: "not-invited" },
		assessment: { status: "inviting" },
	},
};

/**
 * What the application workflow knows. A signal's event is checked against it and applied at
 * once, or rejected when it does not fit (`apply`); the main loop reacts to what changed. The
 * phase is worked out from it (phase.ts), never stored.
 *
 *   const state = ApplicationState.initial(applicationId);
 *   state.apply({ kind: "applied" });  // true: applied
 *   state.apply({ kind: "applied" });  // false: already applied, nothing changes
 *   state.markScreened();              // screened
 *   state.markInterviewInvited({ id, chargeId, expiresAt });
 *   state.apply({ kind: "interview-ended", interviewId: id, reason: "covered" });  // ending
 *   state.markInterviewClosed();       // completed
 *   state.apply({ kind: "assessment-assigned" });  // inviting
 *   continueAsNew({ applicationId, state: state.toObject() });
 *
 *   const fresh = ApplicationState.initial(applicationId);
 *   fresh.apply({ kind: "reset", to: "screening-interview" });  // true: screened, inviting
 *   fresh.apply({ kind: "applied" });  // false: already applied
 *   // { kind: "reset", to: "candidate-analysis" } on a fresh run: applied, screening
 */
export class ApplicationState {
	readonly applicationId: string;
	private isApplied: boolean;
	private isScreened: boolean;
	private interviewState: InterviewRunState | null;
	private assessmentState: AssessmentRunState | null;

	private constructor(data: ApplicationRunState) {
		this.applicationId = data.applicationId;
		this.isApplied = data.applied;
		this.isScreened = data.screened;
		// A run handed on by a build from before interviews carries no interview.
		this.interviewState = data.interview ?? null;
		this.assessmentState = data.assessment ?? null;
	}

	/** A new run's state: nothing has happened yet. */
	static initial(applicationId: string): ApplicationState {
		return new ApplicationState({
			applicationId,
			applied: false,
			screened: false,
			interview: null,
			assessment: null,
		});
	}

	/** The state a previous run handed on. */
	static from(data: ApplicationRunState): ApplicationState {
		return new ApplicationState(data);
	}

	/** The plain data to hand the next run. */
	toObject(): ApplicationRunState {
		return {
			applicationId: this.applicationId,
			applied: this.isApplied,
			screened: this.isScreened,
			interview: this.interviewState,
			assessment: this.assessmentState,
		};
	}

	get applied(): boolean {
		return this.isApplied;
	}

	get screened(): boolean {
		return this.isScreened;
	}

	get interview(): InterviewRunState | null {
		return this.interviewState;
	}

	get assessment(): AssessmentRunState | null {
		return this.assessmentState;
	}

	/**
	 * Applies the event if it fits the state, and says whether it did. One that does not fit
	 * changes nothing. Each kind has its own method, saying when it fits, in a map by kind: a
	 * kind added to the events (@xhire/workflows) without one does not compile.
	 */
	apply(event: ApplicationEvent): boolean {
		const handlers: Handlers = {
			applied: () => this.applyApplied(),
			"interview-ended": (ended) => this.applyInterviewEnded(ended),
			reset: (reset) => this.applyReset(reset),
			"interview-reopened": (reopened) => this.applyInterviewReopened(reopened),
			"assessment-assigned": () => this.applyAssessmentAssigned(),
			"assessment-opened": (opened) => this.applyAssessmentOpened(opened),
			"assessment-submitted": () => this.applyAssessmentSubmitted(),
		};
		return handle(handlers, event);
	}

	/**
	 * The candidate applied: screening starts. Only the first counts: a second, from a request
	 * retried after a timeout, is rejected, so the candidate is not screened again.
	 */
	private applyApplied(): boolean {
		if (this.isApplied) return false;
		this.isApplied = true;
		return true;
	}

	/**
	 * The agent ended the interview: it is ending, its charge to settle. Rejected for an
	 * interview the candidate is not invited to, or one already ended or expired.
	 */
	private applyInterviewEnded({
		interviewId,
		reason,
	}: Extract<ApplicationEvent, { kind: "interview-ended" }>): boolean {
		const interview = this.interviewState;
		if (interview?.status !== "invited" || interview.id !== interviewId) return false;
		this.interviewState = {
			status: "ending",
			id: interview.id,
			chargeId: interview.chargeId,
			reason,
		};
		return true;
	}

	/**
	 * Development's rewind started this run at the start of a stage (`to`), having ended the run
	 * before and deleted everything from the stage on (web/src/server/inspect.ts,
	 * web/src/server/assessments/rewind.ts): the run takes that stage's start (RESETS). Fits only
	 * a run that has done nothing yet: one that has (applied, or reset already) rejects it, as its
	 * work would go on beside the reset's.
	 */
	private applyReset({ to }: Extract<ApplicationEvent, { kind: "reset" }>): boolean {
		if (this.isApplied) return false;
		const start = RESETS[to];
		this.isApplied = start.applied;
		this.isScreened = start.screened;
		this.interviewState = start.interview;
		this.assessmentState = start.assessment;
		return true;
	}

	/**
	 * Development's rewind after the plan reopened the screening interview, having ended the run
	 * before, kept the interview and its plan, wiped what happened since the invitation, held its
	 * charge again and opened the invitation afresh (web/src/server/inspect.ts): the run starts
	 * screened and invited to it, until expiresAt, so it waits for the call with no plan written
	 * again. Fits only a run that has done nothing yet, as a reset does.
	 */
	private applyInterviewReopened({
		interviewId,
		chargeId,
		expiresAt,
	}: Extract<ApplicationEvent, { kind: "interview-reopened" }>): boolean {
		if (this.isApplied) return false;
		this.isApplied = true;
		this.isScreened = true;
		this.interviewState = { status: "invited", id: interviewId, chargeId, expiresAt };
		this.assessmentState = null;
		return true;
	}

	/**
	 * The candidate moves on to the assessment: they are to be invited. Rejected until the
	 * screening interview is over, and once assigned.
	 */
	private applyAssessmentAssigned(): boolean {
		const status = this.interviewState?.status;
		if (this.assessmentState !== null || status === undefined || !INTERVIEW_OVER.has(status))
			return false;
		this.assessmentState = { status: "inviting" };
		return true;
	}

	/**
	 * The candidate opened the assessment: the reminders to submit it start from openedAt, unless
	 * they went dormant, which stops the reminders for good. Only the first opening counts.
	 */
	private applyAssessmentOpened({
		openedAt,
	}: Extract<ApplicationEvent, { kind: "assessment-opened" }>): boolean {
		const assessment = this.assessmentState;
		if (assessment?.status !== "invited" || assessment.line !== "start") return false;
		this.assessmentState = {
			...assessment,
			line: "submit",
			since: openedAt,
			reminders: 0,
			due: false,
		};
		return true;
	}

	/** The candidate's repository was accepted: the charge is to hold. Only the first counts. */
	private applyAssessmentSubmitted(): boolean {
		if (this.assessmentState?.status !== "invited") return false;
		this.assessmentState = { status: "holding" };
		return true;
	}

	/** Screening has run and its results are saved. */
	markScreened(): void {
		this.isScreened = true;
	}

	/** The candidate is invited to the interview, its charge held, until expiresAt. */
	markInterviewInvited({
		id,
		chargeId,
		expiresAt,
	}: {
		id: string;
		chargeId: string;
		expiresAt: number;
	}): void {
		this.interviewState = { status: "invited", id, chargeId, expiresAt };
	}

	/** No plan could be written: the candidate is not invited, and the charge was cancelled. */
	markInterviewNotInvited(): void {
		this.interviewState = { status: "not-invited" };
	}

	/**
	 * When the run next has work of its own, in ms since the epoch: the interview's invitation
	 * running out, or the assessment's next reminder (2 sent → since + 3 × 2 days). Null when
	 * nothing waits on the clock.
	 */
	get deadline(): number | null {
		if (this.interviewState?.status === "invited") return this.interviewState.expiresAt;
		const assessment = this.assessmentState;
		if (assessment?.status !== "invited" || assessment.due || assessment.dormant) return null;
		return assessment.since + (assessment.reminders + 1) * REMINDER_INTERVAL_MS;
	}

	/**
	 * The deadline passed: the interview's invitation ran out before it ended, its charge to
	 * cancel, or the assessment's next reminder is due.
	 */
	markDeadlinePassed(): void {
		const interview = this.interviewState;
		if (interview?.status === "invited") {
			this.interviewState = { status: "expiring", id: interview.id, chargeId: interview.chargeId };
			return;
		}
		const assessment = this.assessmentState;
		if (assessment?.status === "invited" && !assessment.dormant)
			this.assessmentState = { ...assessment, due: true };
	}

	/**
	 * The interview's end is recorded and its charge settled, or its expiry recorded and its
	 * charge cancelled: completed, or expired.
	 */
	markInterviewClosed(): void {
		const interview = this.interviewState;
		if (interview?.status === "ending")
			this.interviewState = { status: "completed", id: interview.id, reason: interview.reason };
		if (interview?.status === "expiring")
			this.interviewState = { status: "expired", id: interview.id };
	}

	/** The assessment is assigned at assignedAt: the candidate is reminded to start it from then. */
	markAssessmentInvited(assignedAt: number): void {
		if (this.assessmentState?.status !== "inviting") return;
		this.assessmentState = {
			status: "invited",
			line: "start",
			since: assignedAt,
			reminders: 0,
			due: false,
			dormant: false,
		};
	}

	/**
	 * The reminder due on `line` was sent. One for a line the candidate has since moved past, by
	 * opening the assessment while it was sent, changes nothing.
	 */
	markAssessmentReminded(line: ReminderLine): void {
		const assessment = this.dueOn(line);
		if (assessment !== null)
			this.assessmentState = { ...assessment, reminders: assessment.reminders + 1, due: false };
	}

	/** The reminders on `line` went unanswered: dormant, with no reminder after. */
	markAssessmentDormant(line: ReminderLine): void {
		const assessment = this.dueOn(line);
		if (assessment !== null) this.assessmentState = { ...assessment, due: false, dormant: true };
	}

	/** The assessment's charge is held: the submitted repository is to archive. */
	markAssessmentCharged(chargeId: string): void {
		if (this.assessmentState?.status === "holding")
			this.assessmentState = { status: "archiving", chargeId };
	}

	/** The submitted repository is archived: it is to evaluate. */
	markAssessmentArchived(): void {
		const assessment = this.assessmentState;
		if (assessment?.status === "archiving")
			this.assessmentState = { status: "evaluating", chargeId: assessment.chargeId };
	}

	/** The submission is evaluated, and its charge settled or cancelled. */
	markAssessmentEvaluated(): void {
		if (this.assessmentState?.status === "evaluating")
			this.assessmentState = { status: "evaluated" };
	}

	/** The assessment, when a reminder is due on `line`; null otherwise. */
	private dueOn(line: ReminderLine): InvitedAssessment | null {
		const assessment = this.assessmentState;
		if (assessment?.status !== "invited" || !assessment.due || assessment.line !== line)
			return null;
		return assessment;
	}
}
