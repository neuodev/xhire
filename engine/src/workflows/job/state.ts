import { defineSignal, log, setHandler } from "@temporalio/workflow";
import { type ApplicationId, ApplicationIdSchema, type JobId, JobIdSchema } from "@xhire/common";
import {
	ApplicationIdlePhaseSchema,
	type ApplicationPhase,
	ApplicationPhaseSchema,
	JOB_SIGNAL_NAMES,
	JOB_SIGNALS,
	type JobSignal,
	type JobSignalPayload,
} from "@xhire/workflows";
import { type Draft, produce } from "immer";
import { z } from "zod";

import { isSamePhase } from "@/workflows/application/phase";
import type { JobPhase } from "@/workflows/job/phase";
import type { Advance, RoundDecision } from "@/workflows/job/selection";

/** How many applications one activity signals at a time: 1,000 applicants → 20 activities. */
export const SIGNAL_BATCH = 50;

/** An application the last round chose, as it is kept until it has been told. */
const AdvanceSchema = z.strictObject({
	applicationId: ApplicationIdSchema,
	from: ApplicationIdlePhaseSchema,
	to: ApplicationPhaseSchema,
});

/**
 * A signal received and not yet applied: its name and its parsed payload, as the work loop applies it.
 *   { signal: "phase-reached", payload: { applicationId, phase, version: 2 } }
 */
const PendingSignalSchema = z.discriminatedUnion("signal", [
	z.strictObject({ signal: z.literal("applied"), payload: JOB_SIGNALS.applied }),
	z.strictObject({ signal: z.literal("resume"), payload: JOB_SIGNALS.resume }),
	z.strictObject({ signal: z.literal("phase-reached"), payload: JOB_SIGNALS["phase-reached"] }),
	z.strictObject({ signal: z.literal("credit-added"), payload: JOB_SIGNALS["credit-added"] }),
	z.strictObject({
		signal: z.literal("advance-requested"),
		payload: JOB_SIGNALS["advance-requested"],
	}),
	z.strictObject({
		signal: z.literal("application-deleted"),
		payload: JOB_SIGNALS["application-deleted"],
	}),
]);

/** A pending signal of these names: PendingSignal<"applied"> carries `applied`'s payload. */
type PendingSignal<S extends JobSignal = JobSignal> = {
	[Name in S]: { signal: Name; payload: JobSignalPayload<Name> };
}[S];

/**
 * What a run hands the next at continue-as-new: plain data, no methods. Parsed when a run picks it up,
 * so a shape from an older build is refused rather than half read, and the run rebuilds from D1 instead
 * (index.ts, `readStartingState`):
 *
 *   { jobId, pendingSignals: [], queue: [], toSignal: [], phaseByApplication: {}, versionByApplication: {}, advances: [], due: true, wakeAt: null } → as it is
 *   { jobId, toSignal: [] }                                                               → refused
 */
export const JobRunStateSchema = z.strictObject({
	jobId: JobIdSchema,
	/** Signals received and not yet applied, oldest first: part of the state, so the next run gets them. */
	pendingSignals: z.array(PendingSignalSchema),
	/** Applications not yet released to be read, in the order they applied. */
	queue: z.array(ApplicationIdSchema),
	/**
	 * Applications this run still has to signal, the oldest first. Not that they have never been: a round
	 * adds those it releases, and a fresh run puts back everyone released (index.ts), as a repeat is safe.
	 */
	toSignal: z.array(ApplicationIdSchema),
	/** Where each application stands, by application. */
	phaseByApplication: z.record(ApplicationIdSchema, ApplicationPhaseSchema),
	/** The newest report known of each application, by application: any no newer is ignored. */
	versionByApplication: z.record(ApplicationIdSchema, z.number().int()),
	/** Those the last round chose, still to be told. */
	advances: z.array(AdvanceSchema),
	/** Whether something changed that the last round did not see. */
	due: z.boolean(),
	/** When a candidate kept for more to choose from has waited long enough, in ms; null if none. */
	wakeAt: z.number().int().nullable(),
});

export type JobRunState = z.infer<typeof JobRunStateSchema>;

/** What a round is decided from, as the run hands it to the activity. */
export type RoundAsked = {
	jobId: JobId;
	/** Where each released application stands: the run's `phaseByApplication`, without those still queued. */
	phaseByReleasedApplication: Record<ApplicationId, ApplicationPhase>;
	/** How many are still unreleased. */
	unreleasedCount: number;
};

/** What the run records of each step it has just done. */
type StepPayloads = {
	/** These applications' workflows have started. */
	"applications-signalled": { applicationIds: readonly ApplicationId[] };
	/** These applications were told to move on. */
	"applications-advanced": { advances: readonly Advance[] };
	/** The round decided this. */
	"round-decided": RoundDecision;
	/** A candidate kept for more to choose from has waited long enough. */
	"deadline-passed": Record<string, never>;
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

/** Where an application stands from the moment its candidate applies: waiting to be read. */
const APPLIED_PHASE: ApplicationPhase = { name: "analysis", sub: "reading" };

/** The phase of an application refused a read: released once more when a round can take it. */
const UNREAD_PHASE: ApplicationPhase = { name: "analysis", sub: "unread" };

/** Where a move on to the screening interview leaves an application, until it reports. */
const TO_SCREENING: ApplicationPhase = { name: "screening", sub: "inviting" };

/** Where a move on to the assessment leaves an application, until it reports. */
const TO_ASSESSMENT: ApplicationPhase = { name: "assessment", sub: "inviting" };

/** Where a move on to the technical interview leaves an application, until it reports. */
const TO_TECHNICAL: ApplicationPhase = { name: "technical", sub: "inviting" };

/**
 * Every phase an application can be moved on from by hand, and where that leaves it. These are the
 * phases its own workflow moves on from (`advance` in application.ts of @xhire/workflows), so more than
 * the gates' (selection.ts): a screening that ended with no report has no gate, and can still be moved on.
 */
const HAND_MOVES: readonly Pick<Advance, "from" | "to">[] = [
	{ from: { name: "analysis", sub: "analyzed" }, to: TO_SCREENING },
	{ from: { name: "screening", sub: "evaluated" }, to: TO_ASSESSMENT },
	{ from: { name: "screening", sub: "abandoned" }, to: TO_ASSESSMENT },
	{ from: { name: "screening", sub: "completed" }, to: TO_ASSESSMENT },
	{ from: { name: "screening", sub: "dormant" }, to: TO_ASSESSMENT },
	{ from: { name: "screening", sub: "uninvited" }, to: TO_ASSESSMENT },
	{ from: { name: "assessment", sub: "submitted" }, to: { name: "assessment", sub: "holding" } },
	{ from: { name: "assessment", sub: "evaluated" }, to: TO_TECHNICAL },
];

/** What each signal changes. */
const ON_SIGNAL: SignalChanges = {
	/**
	 * Queued once, however often it is sent, and a repeat leaves where it stands alone:
	 *   [a] + a → [a]; [a] + b → [a, b]
	 *   a at screening, invited + a → still screening, invited
	 */
	applied: (data, { applicationId }) => {
		if (data.phaseByApplication[applicationId] !== undefined) return;
		data.queue.push(applicationId);
		data.phaseByApplication[applicationId] = APPLIED_PHASE;
		data.due = true;
	},
	/** Only starts a run, which has already read its applications from D1. */
	resume: () => {},
	/**
	 * The newest phase heard is where it stands, and a rewind in development moves it back, as a rewind
	 * reports with a newer version like any other. A report no newer than what is known, which a fresh
	 * run can already have read from D1, is ignored. One heard from is running, so it leaves the queue,
	 * unless it was refused a read and is first in line again:
	 *   screening, invited (v1) + screening, dormant (v2) → screening, dormant
	 *   screening, dormant (v2) + screening, invited (v3) → screening, invited
	 *   screening, dormant (v2) + screening, invited (v2) → screening, dormant: nothing newer
	 *   queue [a, b] + a analyzed                         → queue [b]
	 *   queue [b] + a unread                              → queue [a, b]
	 * A move still to be sent is dropped, as it was decided before this report; the next round decides again.
	 */
	"phase-reached": (data, { applicationId, phase, version }) => {
		const known = data.versionByApplication[applicationId];
		if (known !== undefined && version <= known) return;
		data.versionByApplication[applicationId] = version;
		data.phaseByApplication[applicationId] = phase;
		data.advances = data.advances.filter((advance) => advance.applicationId !== applicationId);
		data.queue = data.queue.filter((id) => id !== applicationId);
		if (isSamePhase(phase, UNREAD_PHASE)) data.queue.unshift(applicationId);
		data.due = true;
	},
	/** Nothing to keep: the round reads the credit from D1. */
	"credit-added": (data) => {
		data.due = true;
	},
	/**
	 * Queues the move from where the run knows the application stands, for the advancing sub-phase to carry
	 * out as it does a round's: written to D1, then sent, then counted. It skips the gates, and goes first,
	 * as a round is only decided once the moves queued are sent. Asked twice, it is queued once. One the run
	 * does not know, or that has nowhere to be moved on to, stays where it is:
	 *   a at analysis, analyzed                       → advances [a: analyzed → screening, inviting]
	 *   a at analysis, analyzed; asked twice          → advances [a: analyzed → screening, inviting]
	 *   a at screening, invited: the call is not over → no change
	 *   a unknown                                     → no change
	 * One still in the queue has not been released to be read, which is the first gate, so it is released:
	 *   queue [a, b] + a → queue [b], toSignal [a]
	 */
	"advance-requested": (data, { applicationId }) => {
		if (data.queue.includes(applicationId)) {
			data.queue = data.queue.filter((id) => id !== applicationId);
			data.toSignal.push(applicationId);
			return;
		}
		const phase = data.phaseByApplication[applicationId];
		if (phase === undefined) return;
		const move = HAND_MOVES.find((each) => isSamePhase(each.from, phase));
		if (move === undefined) return;
		data.advances = [
			...data.advances.filter((advance) => advance.applicationId !== applicationId),
			{ applicationId, from: move.from, to: move.to },
		];
	},
	/**
	 * Forgets the application everywhere the run holds it, so no later step signals a workflow with nothing
	 * behind it, and asks for a round, as its seat and credit are free again:
	 *   queue [a, b], toSignal [a], advances [a], a known + a → queue [b], toSignal [], advances [], a unknown
	 *   a unknown + a                                         → only a round asked for
	 */
	"application-deleted": (data, { applicationId }) => {
		data.queue = data.queue.filter((id) => id !== applicationId);
		data.toSignal = data.toSignal.filter((id) => id !== applicationId);
		data.advances = data.advances.filter((advance) => advance.applicationId !== applicationId);
		delete data.phaseByApplication[applicationId];
		delete data.versionByApplication[applicationId];
		data.due = true;
	},
};

/** What each step the run has just done changes. */
const ON_STEP: StepChanges = {
	/** They leave the list, and one a signal added while they were sent stays: [a, b, c] − [a, b] → [c]. */
	"applications-signalled": (data, { applicationIds }) => {
		const signalled = new Set(applicationIds);
		data.toSignal = data.toSignal.filter((id) => !signalled.has(id));
	},
	/** They no longer wait, so they are not advanced again, until one reports that it does. */
	"applications-advanced": (data, { advances }) => {
		const told = new Set(advances.map(({ applicationId }) => applicationId));
		data.advances = data.advances.filter(({ applicationId }) => !told.has(applicationId));
		for (const { applicationId, to } of advances) data.phaseByApplication[applicationId] = to;
	},
	/**
	 * The oldest of the queue are released, and the round is no longer due. A signal received while it was
	 * decided is applied after this, so it makes another round due:
	 *   queue [a, b, c], releaseCount 2 → toSignal [a, b], queue [c]
	 */
	"round-decided": (data, { releaseCount, advances, wakeAt }) => {
		data.due = false;
		data.toSignal.push(...data.queue.slice(0, releaseCount));
		data.queue = data.queue.slice(releaseCount);
		data.advances = [...advances];
		data.wakeAt = wakeAt;
	},
	/** A round is due, and the deadline is spent: the round sets the next one, if anyone still waits. */
	"deadline-passed": (data) => {
		data.due = true;
		data.wakeAt = null;
	},
};

/**
 * What the job workflow knows. It changes in one place (`move`), by what the outside world says
 * happened (`apply`), or what the run has just done (`record`). The phase is worked out from it
 * (`determinePhase`), never stored.
 *
 *   const state = JobState.from({ jobId, pendingSignals: [], queue: [], toSignal: [], phaseByApplication: {}, versionByApplication: {}, advances: [], due: false, wakeAt: null });
 *   state.apply("applied", { applicationId: "a" });                        // selection, deciding
 *   state.record("round-decided", { releaseCount: 1, advances: [], wakeAt: null }); // selection, releasing
 *   state.record("applications-signalled", { applicationIds: ["a"] });     // idle, waiting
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
	 * Listens for the outside world's events, each on its own signal, and keeps them to be applied
	 * between steps; returns the state, so a run makes it and listens in one line. Only a workflow listens.
	 */
	listen(): this {
		for (const signal of JOB_SIGNAL_NAMES) this.listenTo(signal);
		return this;
	}

	/**
	 * Keeps what the signal says happened, for the work loop to apply. The payload is whatever the sender
	 * sent, so it is parsed against the signal's schema first, and logged and dropped when it is not the
	 * signal's.
	 */
	private listenTo(signal: JobSignal): void {
		setHandler(defineSignal<[unknown]>(signal), (input) => {
			const pending = PendingSignalSchema.safeParse({ signal, payload: input });
			if (pending.success) this.addPendingSignal(pending.data);
			else log.warn("Rejected a payload that is not its signal's", { signal, input });
		});
	}

	/** Keeps a parsed signal to be applied by `applyPendingSignals`, after those already kept. */
	addPendingSignal(pending: PendingSignal): void {
		this.move((data) => {
			data.pendingSignals.push(pending);
		});
	}

	/** Whether a signal has been received and not yet applied. */
	hasPendingSignals(): boolean {
		return this.data.pendingSignals.length > 0;
	}

	/**
	 * Applies every pending signal, oldest first. The work loop calls it between steps, so a step reads
	 * and records the state with nothing changing underneath it:
	 *   moving a on, a reports flagged meanwhile → recorded as moved on, then flagged
	 */
	applyPendingSignals(): void {
		const pending = this.data.pendingSignals;
		this.move((data) => {
			data.pendingSignals = [];
		});
		for (const each of pending) this.applyPendingSignal(each);
	}

	/** Applies one pending signal, its name choosing which payload it carries. */
	private applyPendingSignal<S extends JobSignal>(pending: PendingSignal<S>): void {
		this.apply(pending.signal, pending.payload);
	}

	/** The plain data to hand the next run. */
	toObject(): JobRunState {
		return this.data;
	}

	/** The job this run is for. */
	get jobId(): JobId {
		return this.data.jobId;
	}

	/** When a candidate kept for more to choose from has waited long enough; null if none. */
	get wakeAt(): number | null {
		return this.data.wakeAt;
	}

	/**
	 * The phase the job is in (phase.ts), worked out from the state, never stored, so the two cannot
	 * disagree. A round's results are carried out before another is decided:
	 *   toSignal ["a"]           → selection, releasing
	 *   advances [a]             → selection, advancing
	 *   neither; a round is due  → selection, deciding
	 *   neither; none due        → idle, waiting
	 */
	determinePhase(): JobPhase {
		if (this.data.toSignal.length > 0) return { name: "selection", sub: "releasing" };
		if (this.data.advances.length > 0) return { name: "selection", sub: "advancing" };
		if (this.data.due) return { name: "selection", sub: "deciding" };
		return { name: "idle", sub: "waiting" };
	}

	/** The applications to signal next, at most SIGNAL_BATCH, the oldest first. */
	readApplicationsToSignal(): ApplicationId[] {
		return this.data.toSignal.slice(0, SIGNAL_BATCH);
	}

	/** The applications to advance next, at most SIGNAL_BATCH, the oldest first. */
	readAdvances(): Advance[] {
		return this.data.advances.slice(0, SIGNAL_BATCH);
	}

	/**
	 * What the next round is decided from. Those still queued are only counted, so a long queue adds
	 * nothing to the request:
	 *   queue [a], phaseByApplication { a: reading, b: analyzed } → phaseByReleasedApplication { b: analyzed }, unreleasedCount 1
	 */
	readRoundAsked(): RoundAsked {
		const queued = new Set<string>(this.data.queue);
		return {
			jobId: this.data.jobId,
			phaseByReleasedApplication: Object.fromEntries(
				Object.entries(this.data.phaseByApplication).filter(([id]) => !queued.has(id)),
			),
			unreleasedCount: this.data.queue.length,
		};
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
