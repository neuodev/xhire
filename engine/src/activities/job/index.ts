import { ApplicationFailure } from "@temporalio/activity";
import type { JobFullState } from "@xhire/db/node";
import { models } from "@xhire/db/node";

import { workflows } from "@/clients/temporal";

/**
 * The job workflow's activities: reading what a run rebuilds its Temporal state from, and starting
 * its applications' workflows.
 */

/**
 * Reads what a run started with no state handed on needs to rebuild its Temporal state from D1. An
 * unknown job fails without retry: there is nothing for the run to do, and reading again finds
 * nothing more.
 */
export async function readJobDbState(jobId: string): Promise<JobFullState> {
	const dbState = await models.jobs.getFullState(jobId);
	if (dbState === null) throw ApplicationFailure.nonRetryable(`No job ${jobId}`, "JobNotFound");
	return dbState;
}

/**
 * Starts each application's workflow, side by side. Safe to run again, for all of them or the ones a
 * failed attempt missed: a repeated signal changes nothing.
 */
export async function signalApplications({
	applicationIds,
}: {
	applicationIds: readonly string[];
}): Promise<void> {
	await Promise.all(applicationIds.map((id) => workflows().application.signal(id, "applied", {})));
}
