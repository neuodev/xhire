import type { InterviewEndReason } from "@xhire/common";
import type { ApplicationEvent, ApplicationReset } from "@xhire/workflows";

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
};

/** An event's kind: "applied", "interview-ended", "reset". */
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
type Start = Pick<Required<ApplicationRunState>, "applied" | "screened" | "interview">;

/**
 * The state at the start of each stage a reset starts a fresh run at (APPLICATION_RESETS), so the
 * phase follows from it (phase.ts):
 *   candidate-analysis    applied, not screened              → screening
 *   screening-interview   applied, screened, not invited     → inviting
 */
const RESETS: Record<ApplicationReset, Start> = {
	"candidate-analysis": { applied: true, screened: false, interview: null },
	"screening-interview": { applied: true, screened: true, interview: null },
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
 *   state.markInvited({ id, chargeId, expiresAt });
 *   state.apply({ kind: "interview-ended", interviewId: id, reason: "covered" });  // ending
 *   state.markClosed();                // completed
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

	private constructor(data: ApplicationRunState) {
		this.applicationId = data.applicationId;
		this.isApplied = data.applied;
		this.isScreened = data.screened;
		// A run handed on by a build from before interviews carries no interview.
		this.interviewState = data.interview ?? null;
	}

	/** A new run's state: nothing has happened yet. */
	static initial(applicationId: string): ApplicationState {
		return new ApplicationState({
			applicationId,
			applied: false,
			screened: false,
			interview: null,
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
	 * before and deleted everything from the stage on (web/src/server/inspect.ts): the run takes
	 * that stage's start (RESETS). Fits only a run that has done nothing yet: one that has
	 * (applied, or reset already) rejects it, as its work would go on beside the reset's.
	 */
	private applyReset({ to }: Extract<ApplicationEvent, { kind: "reset" }>): boolean {
		if (this.isApplied) return false;
		const start = RESETS[to];
		this.isApplied = start.applied;
		this.isScreened = start.screened;
		this.interviewState = start.interview;
		return true;
	}

	/** Screening has run and its results are saved. */
	markScreened(): void {
		this.isScreened = true;
	}

	/** The candidate is invited to the interview, its charge held, until expiresAt. */
	markInvited({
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
	markNotInvited(): void {
		this.interviewState = { status: "not-invited" };
	}

	/**
	 * When the invitation runs out, in ms since the epoch; null unless the candidate is invited
	 * and the interview not yet ended.
	 */
	get deadline(): number | null {
		if (this.interviewState?.status !== "invited") return null;
		return this.interviewState.expiresAt;
	}

	/** The invitation ran out before the interview ended: its charge is to cancel. */
	markExpiring(): void {
		const interview = this.interviewState;
		if (interview?.status !== "invited") return;
		this.interviewState = { status: "expiring", id: interview.id, chargeId: interview.chargeId };
	}

	/**
	 * The interview's end is recorded and its charge settled, or its expiry recorded and its
	 * charge cancelled: completed, or expired.
	 */
	markClosed(): void {
		const interview = this.interviewState;
		if (interview?.status === "ending")
			this.interviewState = { status: "completed", id: interview.id, reason: interview.reason };
		if (interview?.status === "expiring")
			this.interviewState = { status: "expired", id: interview.id };
	}
}
