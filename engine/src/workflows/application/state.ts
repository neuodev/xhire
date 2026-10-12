import type { ApplicationEvent } from "@xhire/workflows";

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
 *   continueAsNew({ applicationId, state: state.toObject() });
 */
export class ApplicationState {
	readonly applicationId: string;
	private isApplied: boolean;
	private isScreened: boolean;

	private constructor(data: ApplicationRunState) {
		this.applicationId = data.applicationId;
		this.isApplied = data.applied;
		this.isScreened = data.screened;
	}

	/** A new run's state: nothing has happened yet. */
	static initial(applicationId: string): ApplicationState {
		return new ApplicationState({ applicationId, applied: false, screened: false });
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
		};
	}

	get applied(): boolean {
		return this.isApplied;
	}

	get screened(): boolean {
		return this.isScreened;
	}

	/**
	 * Applies the event if it fits the state, and says whether it did. One that does not fit
	 * changes nothing: a second `applied`, from a request retried after a timeout, is rejected,
	 * so the candidate is not screened again.
	 */
	apply(event: ApplicationEvent): boolean {
		switch (event.kind) {
			case "applied":
				if (this.isApplied) return false;
				this.isApplied = true;
				return true;
		}
	}

	/** Screening has run and its results are saved. */
	markScreened(): void {
		this.isScreened = true;
	}
}
