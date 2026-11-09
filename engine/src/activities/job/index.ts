import { ApplicationFailure } from "@temporalio/activity";
import type { ApplicationId, JobId } from "@xhire/common";
import { type JobApplicationState, models } from "@xhire/db/node";
import {
	type ApplicationIdlePhase,
	type ApplicationPhase,
	ApplicationPhaseSchema,
} from "@xhire/workflows";

import { workflows } from "@/clients/temporal";
import { sumFunds } from "@/gates/seats";
import { isSamePhase } from "@/workflows/application/phase";
import { rebuildState } from "@/workflows/application/rebuild";
import { ApplicationState } from "@/workflows/application/state";
import {
	type Advance,
	decideRound,
	type RoundDecision,
	type RoundFacts,
} from "@/workflows/job/selection";

/**
 * The job workflow's activities, and what an application's workflow tells it: reading what a run
 * rebuilds its Temporal state from, deciding a round, starting its applications' workflows, moving
 * them on, and reporting the phase one of them came to rest in.
 */

/**
 * One of the job's applications, where it stands, whether the job has released it to be read, and how
 * many reports the job can ignore as older than this.
 */
type JobApplication = {
	id: ApplicationId;
	phase: ApplicationPhase;
	released: boolean;
	version: number;
};

/**
 * What a job's fresh run rebuilds from: its applications, the oldest first, and where each stands. Only
 * that, as a job's whole read could be megabytes in the run's history.
 *
 *   { applications: [{ id: "0b6f2c9e-…", phase: { name: "screening", sub: "dormant" }, released: true, version: 2 }] }
 */
export type JobDbState = { applications: JobApplication[] };

/**
 * Where an application stands once the move the job ordered is counted. D1 still at the phase the move
 * left means the application has not written anything of it yet, so it is already where the move takes
 * it. Anywhere else, it has gone on from there, and D1 says where:
 *   D1 analyzed, moved from analyzed to inviting → inviting
 *   D1 analyzed, no move                         → analyzed
 *   D1 invited, moved from analyzed to inviting  → invited
 */
function applyReservedAdvance({
	phase,
	advance,
}: {
	phase: ApplicationPhase;
	advance: JobApplicationState["advance"];
}): ApplicationPhase {
	if (advance === null) return phase;
	const stillThere = isSamePhase(phase, ApplicationPhaseSchema.parse(advance.from));
	return stillThere ? ApplicationPhaseSchema.parse(advance.to) : phase;
}

/**
 * The application and its phase, worked out as its own workflow works it out (rebuild.ts), and with the
 * move the job ordered. Analysis is charged as it is released, so an application with no live charge
 * for it has not been:
 *   analysis charge pending or settled  → released
 *   no charge, or only cancelled ones   → not released
 */
function readJobApplication({
	application,
	now,
}: {
	application: JobApplicationState;
	now: number;
}): JobApplication {
	const state = ApplicationState.from(rebuildState({ dbState: application, now }));
	return {
		id: application.applicationId,
		phase: applyReservedAdvance({ phase: state.determinePhase(), advance: application.advance }),
		released: application.charges.some(
			(charge) => charge.stage === "analysis" && charge.status !== "cancelled",
		),
		version: application.version,
	};
}

/**
 * Reads what a run started with no state handed on needs to rebuild its Temporal state from D1. An
 * unknown job fails without retry: there is nothing for the run to do, and reading again finds
 * nothing more.
 */
export async function readJobDbState(jobId: JobId): Promise<JobDbState> {
	const dbState = await models.jobs.readFullState(jobId);
	if (dbState === null) throw ApplicationFailure.nonRetryable(`No job ${jobId}`, "JobNotFound");
	const now = Date.now();
	return {
		applications: dbState.applications.map((application) =>
			readJobApplication({ application, now }),
		),
	};
}

/** A round that moves nobody, for a job no longer open. */
const NO_ROUND: RoundDecision = { releaseCount: 0, advances: [], wakeAt: null };

/**
 * Reads the job's caps, charges, credit and scores, and decides this round (selection.ts). A job not
 * open moves nobody. An unknown job fails without retry. Safe to run again: it writes nothing.
 *
 *   { jobId, phaseByReleasedApplication: {}, unreleasedCount: 1 }, an open job with credit → { releaseCount: 1, advances: [], wakeAt: null }
 *   any job not open                                                           → { releaseCount: 0, advances: [], wakeAt: null }
 */
export async function decideNextRound({
	jobId,
	phaseByReleasedApplication,
	unreleasedCount,
}: {
	jobId: JobId;
	phaseByReleasedApplication: RoundFacts["phaseByReleasedApplication"];
	unreleasedCount: number;
}): Promise<RoundDecision> {
	const round = await models.rounds.readRoundData(jobId);
	if (round === null) throw ApplicationFailure.nonRetryable(`No job ${jobId}`, "JobNotFound");
	if (round.status !== "open") return NO_ROUND;
	return decideRound({
		phaseByReleasedApplication,
		unreleasedCount,
		capByStage: round.capByStage,
		chargedCountByStage: round.chargedCountByStage,
		funds: sumFunds({
			available: round.available,
			chargedCountByStage: round.chargedCountByStage,
		}),
		scores: round.scores,
		now: Date.now(),
	});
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
 * Writes the moves down, then tells each application to move on from the phase it was seen at, side by
 * side, so a job restarted before an application has written anything still counts it as moved on. Safe
 * to run again, for all of them or the ones a failed attempt missed: an application already moved on is
 * no longer at that phase, so nothing changes.
 */
export async function advanceApplications({
	advances,
}: {
	advances: readonly Advance[];
}): Promise<void> {
	await models.applications.reserveAdvances(advances);
	await Promise.all(
		advances.map(({ applicationId, from }) =>
			workflows().application.signal(applicationId, "advance", { from }),
		),
	);
}

/**
 * Counts the report in D1, then tells the job's workflow an application came to rest in this phase,
 * with that report's version, so the job can ignore anything older. Safe to run again: a repeat only
 * has a higher version, and says the same.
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
	const version = await models.applications.recordPhaseReported(applicationId);
	await workflows().job.signal(jobId, "phase-reached", { applicationId, phase, version });
}
