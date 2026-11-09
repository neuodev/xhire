import { condition, makeContinueAsNewFunc, workflowInfo } from "@temporalio/workflow";
import type { JobArgs } from "@xhire/workflows";

import {
	advanceApplications,
	decideNextRound,
	readJobDbState,
	signalApplications,
} from "@/workflows/job/activities";
import { isIdle, type WorkPhase } from "@/workflows/job/phase";
import { type JobRunState, JobRunStateSchema, JobState } from "@/workflows/job/state";

/**
 * The job workflow: one run per job, above its applications' workflows (@xhire/workflows, job.ts). In
 * rounds, it decides who is read and who goes through each gate (selection.ts, docs/job/gates.md), starts
 * those released, and advances those chosen, in batches.
 *
 * - The outside world reaches it only through signalWithStart. A signal is kept when it arrives, and
 *   the main loop applies what it has received between steps, so nothing changes underneath a step.
 * - The main loop works out the phase from the state (phase.ts) and runs that phase's work, or sleeps
 *   until a signal arrives, or a candidate kept for more to choose from has waited long enough. Idle
 *   with neither, it waits with no timer, so it costs nothing.
 * - Any run can be terminated: a fresh one reads the job's applications from D1, signals each one
 *   already released again, and queues the rest. A signal to a running application at rest makes it
 *   report again, as D1 cannot say what a live workflow is about to write, and one to a terminated
 *   application starts a fresh run, which picks up from D1 in turn, so restarting a job heals its
 *   applications.
 * - An idle run continues as new when its history grows long, or when a newer build of the engine
 *   is the deployment's target, so no run stays on an old build forever.
 */

/**
 * What a run starts with: the job, and the state the previous run handed on. Unknown, as an older
 * build may have handed on another shape (`readStartingState`).
 */
export type JobRun = JobArgs & { state?: unknown };

/** Continues as new on the newest build, carrying the state. */
const continueOnNewestBuild = makeContinueAsNewFunc<typeof job>({
	initialVersioningBehavior: "AUTO_UPGRADE",
});

export async function job({ jobId, state: carried }: JobRun): Promise<void> {
	const starting = await readStartingState({ jobId, state: carried });
	const state = JobState.from(starting).listen();
	while (true) {
		state.applyPendingSignals();
		const phase = state.determinePhase();
		if (isIdle(phase)) {
			await sleep(state);
			continue;
		}
		await findWork(phase)(state);
	}
}

/**
 * What the run picks up from: the state handed on at continue-as-new, when it is this build's shape.
 * On a fresh run, or one handed another shape by an older build, those D1 says were released are
 * signalled again, the rest queued, and a round is due. Signals that arrive during the read wait until
 * the run listens.
 */
async function readStartingState({ jobId, state }: JobRun): Promise<JobRunState> {
	const carried = JobRunStateSchema.safeParse(state);
	if (carried.success) return carried.data;
	const dbState = await readJobDbState(jobId);
	const ids = (released: boolean) =>
		dbState.applications.filter((each) => each.released === released).map(({ id }) => id);

	/**
	 * D1 cannot say which signals the last run got out, so everyone released is signalled again, most of
	 * them for the second time: a terminated application starts a fresh run, and a live one at rest reports
	 * where it stands. Released means a live analysis charge, so one signalled that has not held its charge
	 * yet waits in the queue until a later round signals it again:
	 *   a charged, b not → toSignal [a], queue [b]
	 */
	const queue = ids(false);
	const toSignal = ids(true);
	const phaseByApplication = Object.fromEntries(
		dbState.applications.map(({ id, phase }) => [id, phase]),
	);
	const versionByApplication = Object.fromEntries(
		dbState.applications.map(({ id, version }) => [id, version]),
	);

	return {
		jobId,
		pendingSignals: [],
		queue,
		toSignal,
		phaseByApplication,
		versionByApplication,
		advances: [],
		due: true,
		wakeAt: null,
	};
}

/**
 * Waits until a signal arrives, for the main loop to apply, or a candidate kept for more to choose from
 * has waited long enough, which makes a round due. Before that, continues as new if Temporal suggests
 * it or a newer build is the target: only an idle run can, with no work half done, and any signal still
 * pending is part of the state handed on, so the next run applies it.
 */
async function sleep(state: JobState): Promise<void> {
	const info = workflowInfo();
	if (info.continueAsNewSuggested || info.targetWorkerDeploymentVersionChanged)
		await continueOnNewestBuild({ jobId: state.jobId, state: state.toObject() });
	const signalArrived = () => state.hasPendingSignals();

	// Read once, so the null check narrows it for the arithmetic below.
	const wakeAt = state.wakeAt;
	if (wakeAt === null) return await condition(signalArrived);

	// The workflow's clock, which replays the same. A time already past needs no timer.
	const left = wakeAt - Date.now();
	if (left > 0) {
		const arrivedInTime = await condition(signalArrived, left);
		if (arrivedInTime) return;
	}
	state.record("deadline-passed", {});
}

/** What runs a phase's work and records it on the state. */
type Work = (state: JobState) => Promise<void>;

/**
 * Each phase's sub-phases with work, and what runs each: a sub-phase added to WorkPhase (phase.ts)
 * without one does not compile.
 */
const WORK: {
	[N in WorkPhase["name"]]: Record<Extract<WorkPhase, { name: N }>["sub"], Work>;
} = {
	selection: {
		deciding: runRound,
		releasing: releaseNextBatch,
		advancing: advanceNextBatch,
	},
};

/** What runs this phase's work. */
function findWork(phase: WorkPhase): Work {
	return WORK[phase.name][phase.sub];
}

/** The deciding sub-phase: works out who moves this round, and records it to be carried out. */
async function runRound(state: JobState): Promise<void> {
	const decision = await decideNextRound(state.readRoundAsked());
	state.record("round-decided", decision);
}

/** The releasing sub-phase: signals the next batch of applications to start, and records it. */
async function releaseNextBatch(state: JobState): Promise<void> {
	const applicationIds = state.readApplicationsToSignal();
	await signalApplications({ applicationIds });
	state.record("applications-signalled", { applicationIds });
}

/** The advancing sub-phase: moves on the next batch of applications selected, and records it. */
async function advanceNextBatch(state: JobState): Promise<void> {
	const advances = state.readAdvances();
	await advanceApplications({ advances });
	state.record("applications-advanced", { advances });
}
