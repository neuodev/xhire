import { defineSignal, log, setHandler } from "@temporalio/workflow";
import {
	JOB_SIGNAL_NAMES,
	JOB_SIGNALS,
	type JobSignal,
	type JobSignalPayload,
} from "@xhire/workflows";
import { z } from "zod";

import type { JobPhase } from "@/workflows/job/phase";

/** How many applications one activity signals at a time: 1,000 applicants → 20 activities. */
export const SIGNAL_BATCH = 50;

/**
 * What a run hands the next at continue-as-new: plain data, no methods. Parsed when a run picks it
 * up, so a shape from an older build is refused rather than half read, and the run rebuilds from D1
 * instead (index.ts, `readStartingState`). `unsignalled` holds the applications whose workflow is
 * still to start, once each:
 *
 *   { jobId, unsignalled: ["0b6f2c9e-…"] }  → as it is
 *   { jobId, applicants: 3 }                → refused: not this shape
 */
export const JobRunStateSchema = z.strictObject({
	jobId: z.uuid(),
	unsignalled: z.array(z.uuid()),
});

export type JobRunState = z.infer<typeof JobRunStateSchema>;

/** What the run records of each step it has just done. */
type StepPayloads = {
	/** These applications' workflows have started. */
	"applications-signalled": { applicationIds: readonly string[] };
};

/** A step the run records. */
type Step = keyof StepPayloads;

/** Each signal's change to the applications still to signal, by the signal. */
type SignalChanges = {
	[S in JobSignal]: (unsignalled: readonly string[], payload: JobSignalPayload<S>) => string[];
};

/** Each step's change to the applications still to signal, by the step. */
type StepChanges = {
	[S in Step]: (unsignalled: readonly string[], payload: StepPayloads[S]) => string[];
};

/** What each signal changes. */
const ON_SIGNAL: SignalChanges = {
	/** Added once, however often it is sent: [a] + a → [a]; [a] + b → [a, b]. */
	applied: (unsignalled, { applicationId }) => [...new Set([...unsignalled, applicationId])],
	/** Only starts a run, which has already read its applications from D1. */
	resume: (unsignalled) => [...unsignalled],
};

/** What each step the run has just done changes. */
const ON_STEP: StepChanges = {
	/** They leave the list, and one a signal added while they were sent stays: [a, b, c] − [a, b] → [c]. */
	"applications-signalled": (unsignalled, { applicationIds }) => {
		const signalled = new Set(applicationIds);
		return unsignalled.filter((id) => !signalled.has(id));
	},
};

/**
 * What the job workflow knows. It changes in one place (`move`), by what the outside world says
 * happened (`apply`), or what the run has just done (`record`). The phase is worked out from it
 * (`determinePhase`), never stored.
 *
 *   const state = JobState.from({ jobId, unsignalled: [] });
 *   state.apply("applied", { applicationId: "a" });  // intake, signalling
 *   state.record("applications-signalled", { applicationIds: ["a"] });  // intake, waiting
 */
export class JobState {
	readonly jobId: string;
	private unsignalled: readonly string[];

	private constructor(data: JobRunState) {
		this.jobId = data.jobId;
		this.unsignalled = data.unsignalled;
	}

	/** The live state around a run's plain data: rebuilt from D1, or handed on by the last run. */
	static from(data: JobRunState): JobState {
		return new JobState(data);
	}

	/**
	 * Listens for the outside world's events, each on its own signal, and applies them; returns the
	 * state, so a run makes it and listens in one line. Only a workflow listens.
	 */
	listen(): this {
		for (const signal of JOB_SIGNAL_NAMES) this.listenTo(signal);
		return this;
	}

	/**
	 * Applies what the signal says happened. The payload is whatever the sender sent, so it is parsed
	 * against the signal's schema first, and logged and dropped when it is not the signal's.
	 */
	private listenTo<S extends JobSignal>(signal: S): void {
		setHandler(defineSignal<[unknown]>(signal), (input) => {
			const payload = JOB_SIGNALS[signal].safeParse(input);
			if (payload.success) this.apply(signal, payload.data);
			else log.warn("Rejected a payload that is not its signal's", { signal, input });
		});
	}

	/** The plain data to hand the next run. */
	toObject(): JobRunState {
		return { jobId: this.jobId, unsignalled: [...this.unsignalled] };
	}

	/**
	 * The phase the job is in (phase.ts), worked out from the state, never stored, so the two cannot
	 * disagree:
	 *   ["a"] → intake, signalling
	 *   []    → intake, waiting
	 */
	determinePhase(): JobPhase {
		if (this.unsignalled.length > 0) return { name: "intake", sub: "signalling" };
		return { name: "intake", sub: "waiting" };
	}

	/** The applications to signal next, at most SIGNAL_BATCH, the oldest first. */
	readApplicationsToSignal(): string[] {
		return this.unsignalled.slice(0, SIGNAL_BATCH);
	}

	/** Applies what the signal says happened, by its row in ON_SIGNAL. */
	apply<S extends JobSignal>(signal: S, payload: JobSignalPayload<S>): void {
		const change: SignalChanges[S] = ON_SIGNAL[signal];
		this.move(change(this.unsignalled, payload));
	}

	/** Records a step the run has just done, by its row in ON_STEP. */
	record<S extends Step>(step: S, payload: StepPayloads[S]): void {
		const change: StepChanges[S] = ON_STEP[step];
		this.move(change(this.unsignalled, payload));
	}

	/** The one place the state changes. */
	private move(unsignalled: readonly string[]): void {
		this.unsignalled = unsignalled;
	}
}
