import { defineSignal, log, setHandler } from "@temporalio/workflow";
import { type ApplicationId, ApplicationIdSchema, type JobId, JobIdSchema } from "@xhire/common";
import {
	type ApplicationPhase,
	ApplicationPhaseSchema,
	JOB_SIGNAL_NAMES,
	JOB_SIGNALS,
	type JobSignal,
	type JobSignalPayload,
} from "@xhire/workflows";
import { type Draft, produce } from "immer";
import { z } from "zod";

import type { JobPhase } from "@/workflows/job/phase";
import { type Advance, selectAdvancing } from "@/workflows/job/selection";

/** How many applications one activity signals at a time: 1,000 applicants → 20 activities. */
export const SIGNAL_BATCH = 50;

/**
 * What a run hands the next at continue-as-new: plain data, no methods. Parsed when a run picks it
 * up, so a shape from an older build is refused rather than half read, and the run rebuilds from D1
 * instead (index.ts, `readStartingState`). `unsignalled` holds the applications whose workflow is
 * still to start, once each, and `phases` where each application stands, by application:
 *
 *   { jobId, unsignalled: ["0b6f2c9e-…"], phases: { "3e2d1c0b-…": { name: "screening", sub: "expired" } } }
 *     → as it is
 *   { jobId, unsignalled: ["0b6f2c9e-…"] }
 *     → refused
 */
export const JobRunStateSchema = z.strictObject({
	jobId: JobIdSchema,
	unsignalled: z.array(ApplicationIdSchema),
	phases: z.record(ApplicationIdSchema, ApplicationPhaseSchema),
});

export type JobRunState = z.infer<typeof JobRunStateSchema>;

/** What the run records of each step it has just done. */
type StepPayloads = {
	/** These applications' workflows have started. */
	"applications-signalled": { applicationIds: readonly ApplicationId[] };
	/** These applications were told to move on. */
	"applications-advanced": { advances: readonly Advance[] };
};

/** A step the run records. */
type Step = keyof StepPayloads;

/** A change to the job's data: it edits a draft, and Immer makes the new data of it (`move`). */
type Change = (data: Draft<JobRunState>) => void;

/** Each signal's change to the job's data, by the signal. */
type SignalChanges = {
	[S in JobSignal]: (data: Draft<JobRunState>, payload: JobSignalPayload<S>) => void;
};

/** Each step's change to the job's data, by the step. */
type StepChanges = {
	[S in Step]: (data: Draft<JobRunState>, payload: StepPayloads[S]) => void;
};

/** Where an application stands from the moment its candidate applies: being read. */
const APPLIED_PHASE: ApplicationPhase = { name: "analysis", sub: "reading" };

/** What each signal changes. */
const ON_SIGNAL: SignalChanges = {
	/**
	 * Added once, however often it is sent, and a repeat leaves where it stands alone:
	 *   [a] + a → [a]; [a] + b → [a, b]
	 *   a at screening, invited + a → still screening, invited
	 */
	applied: (data, { applicationId }) => {
		if (!data.unsignalled.includes(applicationId)) data.unsignalled.push(applicationId);
		data.phases[applicationId] ??= APPLIED_PHASE;
	},
	/** Only starts a run, which has already read its applications from D1. */
	resume: () => {},
	/**
	 * The last phase heard is where it stands, as an application sends one at a time, each after the
	 * last was accepted. So a rewind in development moves it back, as it should:
	 *   screening, invited + screening, expired  → screening, expired
	 *   screening, expired + screening, invited  → screening, invited
	 */
	"phase-reached": (data, { applicationId, phase }) => {
		data.phases[applicationId] = phase;
	},
};

/** What each step the run has just done changes. */
const ON_STEP: StepChanges = {
	/** They leave the list, and one a signal added while they were sent stays: [a, b, c] − [a, b] → [c]. */
	"applications-signalled": (data, { applicationIds }) => {
		const signalled = new Set(applicationIds);
		data.unsignalled = data.unsignalled.filter((id) => !signalled.has(id));
	},
	/** They no longer wait, so they are not advanced again, until one reports that it does. */
	"applications-advanced": (data, { advances }) => {
		for (const { applicationId, to } of advances) data.phases[applicationId] = to;
	},
};

/**
 * What the job workflow knows. It changes in one place (`move`), by what the outside world says
 * happened (`apply`), or what the run has just done (`record`). The phase is worked out from it
 * (`determinePhase`), never stored.
 *
 *   const state = JobState.from({ jobId, unsignalled: [], phases: {} });
 *   state.apply("applied", { applicationId: "a" });  // intake, signalling
 *   state.record("applications-signalled", { applicationIds: ["a"] });  // intake, waiting
 *   const phase = { name: "screening", sub: "invited" };
 *   state.apply("phase-reached", { applicationId: "a", phase });  // intake, waiting
 *   const analyzed = { name: "analysis", sub: "analyzed" };
 *   state.apply("phase-reached", { applicationId: "b", phase: analyzed });  // selection, advancing
 *   state.record("applications-advanced", { advances: state.readAdvances() });  // intake, waiting
 */
export class JobState {
	private data: JobRunState;

	private constructor(data: JobRunState) {
		this.data = data;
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
		return this.data;
	}

	get jobId(): JobId {
		return this.data.jobId;
	}

	/**
	 * The phase the job is in (phase.ts), worked out from the state, never stored, so the two cannot
	 * disagree:
	 *   unsignalled ["a"]                → intake, signalling
	 *   none; "b" at a gate              → selection, advancing
	 *   none; nobody waiting             → intake, waiting
	 */
	determinePhase(): JobPhase {
		if (this.data.unsignalled.length > 0) return { name: "intake", sub: "signalling" };
		if (selectAdvancing(this.data.phases).length > 0)
			return { name: "selection", sub: "advancing" };
		return { name: "intake", sub: "waiting" };
	}

	/** The applications to signal next, at most SIGNAL_BATCH, the oldest first. */
	readApplicationsToSignal(): ApplicationId[] {
		return this.data.unsignalled.slice(0, SIGNAL_BATCH);
	}

	/** The applications to advance next, at most SIGNAL_BATCH, the oldest first. */
	readAdvances(): Advance[] {
		return selectAdvancing(this.data.phases).slice(0, SIGNAL_BATCH);
	}

	/** Applies what the signal says happened, by its row in ON_SIGNAL. */
	apply<S extends JobSignal>(signal: S, payload: JobSignalPayload<S>): void {
		const change: SignalChanges[S] = ON_SIGNAL[signal];
		this.move((data) => change(data, payload));
	}

	/** Records a step the run has just done, by its row in ON_STEP. */
	record<S extends Step>(step: S, payload: StepPayloads[S]): void {
		const change: StepChanges[S] = ON_STEP[step];
		this.move((data) => change(data, payload));
	}

	/** The one place the state changes: the rows edit a draft, and Immer makes the new data of it. */
	private move(change: Change): void {
		this.data = produce(this.data, change);
	}
}
