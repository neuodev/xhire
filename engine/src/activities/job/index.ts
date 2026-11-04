import { ApplicationFailure } from "@temporalio/activity";
import type { ApplicationId, JobId } from "@xhire/common";
import { type ApplicationFullState, models } from "@xhire/db/node";
import type { ApplicationIdlePhase, ApplicationPhase } from "@xhire/workflows";

import { workflows } from "@/clients/temporal";
import { rebuildState } from "@/workflows/application/rebuild";
import { ApplicationState } from "@/workflows/application/state";
import type { Advance } from "@/workflows/job/selection";

/**
 * The job workflow's activities, and what an application's workflow tells it: reading what a run
 * rebuilds its Temporal state from, starting its applications' workflows, moving them on, and
 * reporting the phase one of them came to rest in.
 */

/** One of the job's applications, and where it stands. */
type JobApplication = { id: ApplicationId; phase: ApplicationPhase };

/**
 * What a job's fresh run rebuilds from: its applications, and where each stands. Only that, as a job's
 * whole read could be megabytes in the run's history.
 *
 *   { applications: [{ id: "0b6f2c9e-…", phase: { name: "screening", sub: "expired" } }] }
 */
export type JobDbState = { applications: JobApplication[] };

/** The application and its phase, worked out as its own workflow works it out (rebuild.ts). */
function readJobApplication({
	application,
	now,
}: {
	application: ApplicationFullState;
	now: number;
}): JobApplication {
	const state = ApplicationState.from(rebuildState({ dbState: application, now }));
	return { id: application.applicationId, phase: state.determinePhase() };
}

/**
 * Reads what a run started with no state handed on needs to rebuild its Temporal state from D1. An
 * unknown job fails without retry: there is nothing for the run to do, and reading again finds
 * nothing more.
 */
export async function readJobDbState(jobId: JobId): Promise<JobDbState> {
	const dbState = await models.jobs.getFullState(jobId);
	if (dbState === null) throw ApplicationFailure.nonRetryable(`No job ${jobId}`, "JobNotFound");
	const now = Date.now();
	return {
		applications: dbState.applications.map((application) =>
			readJobApplication({ application, now }),
		),
	};
}

/**
 * Starts each application's workflow, side by side. Safe to run again, for all of them or the ones a
 * failed attempt missed: a repeated signal changes nothing.
 */
export async function signalApplications({
	applicationIds,
}: {
	applicationIds: readonly ApplicationId[];
}): Promise<void> {
	await Promise.all(applicationIds.map((id) => workflows().application.signal(id, "applied", {})));
}

/**
 * Tells each application to move on from the phase it was seen at, side by side. Safe to run again,
 * for all of them or the ones a failed attempt missed: an application already moved on is no longer
 * at that phase, so nothing changes.
 */
export async function advanceApplications({
	advances,
}: {
	advances: readonly Advance[];
}): Promise<void> {
	await Promise.all(
		advances.map(({ applicationId, from }) =>
			workflows().application.signal(applicationId, "advance", { from }),
		),
	);
}

/**
 * Tells the job's workflow an application came to rest in this phase. Safe to run again: the job keeps
 * the last it heard, and a repeat says the same.
 */
export async function signalPhaseReached({
	jobId,
	applicationId,
	phase,
}: {
	jobId: JobId;
	applicationId: ApplicationId;
	phase: ApplicationIdlePhase;
}): Promise<void> {
	await workflows().job.signal(jobId, "phase-reached", { applicationId, phase });
}
