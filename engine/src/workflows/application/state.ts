import { ApplicationFailure } from "@temporalio/workflow";
import type { InterviewEndReason } from "@xhire/common";
import type { ApplicationEvent } from "@xhire/workflows";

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

/**
 * What the application workflow knows. A signal's event is checked against it and applied at
 * once, or rejected when it does not fit (`apply`); the main loop reacts to what changed. The
 * phase is worked out from it (phase.ts), never stored.
 *
 *   const state = ApplicationState.initial(applicationId);
 *   state.apply({ kind: "applied" });  // true: applied
 *   state.apply({ kind: "applied" });  // false: already applied, nothing changes
 *   state.markScreened();              // screened
 *   state.apply({ kind: "rescreen" }); // true: screening runs again, then screened
 *   state.markInvited({ id, chargeId, expiresAt });
 *   state.apply({ kind: "interview-ended", interviewId: id, reason: "covered" });  // ending
 *   state.markClosed();                // completed
 *   continueAsNew({ applicationId, state: state.toObject() });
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
	 * changes nothing. Each kind has its own method, saying when it fits. A kind with none is a
	 * bug no retry fixes: the run fails, without retry.
	 */
	apply(event: ApplicationEvent): boolean {
		if (event.kind === "applied") return this.applyApplied();
		if (event.kind === "rescreen") return this.applyRescreen();
		if (event.kind === "interview-ended") return this.applyInterviewEnded(event);
		throw ApplicationFailure.nonRetryable(
			`The application workflow has no handling for the event ${JSON.stringify(event)}`,
			"UnexpectedApplicationEvent",
		);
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
	 * Screening is undone, so the main loop runs it again. Rejected until screening has run
	 * once: before then it is running, or has yet to start.
	 */
	private applyRescreen(): boolean {
		if (!this.isScreened) return false;
		this.isScreened = false;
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
		const { id, chargeId } = interview;
		this.interviewState = { status: "ending", id, chargeId, reason };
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
		const { id, chargeId } = interview;
		this.interviewState = { status: "expiring", id, chargeId };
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
