import { condition, makeContinueAsNewFunc, workflowInfo } from "@temporalio/workflow";
import type { JobArgs } from "@xhire/workflows";

import {
	advanceApplications,
	readJobDbState,
	signalApplications,
} from "@/workflows/job/activities";
import { type IdlePhase, isIdle, isSamePhase, type WorkPhase } from "@/workflows/job/phase";
import { type JobRunState, JobRunStateSchema, JobState } from "@/workflows/job/state";

/**
 * The job workflow: one run per job, above its applications' workflows (@xhire/workflows, job.ts). It
 * starts them, in batches, and advances those waiting for it, as they report (selection.ts). So far it
 * advances everyone; choosing who advances, waits or is rejected comes to it later.
 *
 * - The outside world reaches it only through signalWithStart. A signal's data is applied to the
 *   state at once, and the main loop reacts to what changed.
 * - The main loop works out the phase from the state (phase.ts) and runs that phase's work, or sleeps
 *   until a signal moves it to another phase. Idle, it waits with no timer, so it costs nothing.
 * - Any run can be terminated: a fresh one reads the job's applications from D1 and signals each
 *   again. A signal to a running application changes nothing, and one to a terminated application
 *   starts a fresh run, which picks up from D1 in turn, so restarting a job heals its applications.
 *   A candidate D1 says is waiting is advanced again, which changes nothing for one already moved on.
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
		const phase = state.determinePhase();
		if (isIdle(phase)) {
			await sleep(state, phase);
			continue;
		}
		await findWork(phase)(state);
	}
}

/**
 * What the run picks up from: the state handed on at continue-as-new, when it is this build's shape.
 * On a fresh run, or one handed another shape by an older build, every application D1 holds is still
 * to signal. Signals that arrive during the read wait until the run listens.
 */
async function readStartingState({ jobId, state }: JobRun): Promise<JobRunState> {
	const carried = JobRunStateSchema.safeParse(state);
	if (carried.success) return carried.data;
	const dbState = await readJobDbState(jobId);
	return {
		jobId,
		unsignalled: dbState.applications.map(({ id }) => id),
		phases: Object.fromEntries(dbState.applications.map(({ id, phase }) => [id, phase])),
	};
}

/**
 * Waits until a signal moves the run out of its idle phase. Before that, continues as new if Temporal
 * suggests it or a newer build is the target: only an idle run can, with no work half done.
 */
async function sleep(state: JobState, phase: IdlePhase): Promise<void> {
	const info = workflowInfo();
	if (info.continueAsNewSuggested || info.targetWorkerDeploymentVersionChanged)
		await continueOnNewestBuild({ jobId: state.jobId, state: state.toObject() });
	await condition(() => !isSamePhase(state.determinePhase(), phase));
}

/** What runs a phase's work and records it on the state. */
type Work = (state: JobState) => Promise<void>;

/**
 * Each phase's sub-phases with work, and what runs each: a sub-phase added to WorkPhase (phase.ts)
 * without one does not compile.
 */
const WORK: { [N in WorkPhase["name"]]: Record<Extract<WorkPhase, { name: N }>["sub"], Work> } = {
	intake: { signalling: signalNextBatch },
	selection: { advancing: advanceNextBatch },
};

/** What runs this phase's work. */
function findWork(phase: WorkPhase): Work {
	if (phase.name === "intake") return WORK.intake[phase.sub];
	return WORK.selection[phase.sub];
}

/** The signalling sub-phase: starts the next batch of applications' workflows, and records it. */
async function signalNextBatch(state: JobState): Promise<void> {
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
