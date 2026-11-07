import { condition, makeContinueAsNewFunc, workflowInfo } from "@temporalio/workflow";
import { ANALYSIS_SOURCES } from "@xhire/db/schemas";
import type { ApplicationArgs, ApplicationIdlePhase, ApplicationWorkPhase } from "@xhire/workflows";
import { readApplicationDbState, signalPhaseReached } from "@/workflows/application/activities";
import { analyze } from "@/workflows/application/analysis";
import {
	evaluateAssessment,
	giveUpOnAssessment,
	holdAssessmentCharge,
	inviteToAssessment,
	pullAssessment,
	remindOfAssessment,
} from "@/workflows/application/assessment";
import { runCharged } from "@/workflows/application/billing";
import {
	cancelInterviewCharge,
	evaluateScreening,
	inviteToScreening,
} from "@/workflows/application/interview";
import { isIdle, isSamePhase } from "@/workflows/application/phase";
import { probeInterview } from "@/workflows/application/probe";
import { rebuildState } from "@/workflows/application/rebuild";
import {
	type ApplicationRunState,
	ApplicationRunStateSchema,
	ApplicationState,
} from "@/workflows/application/state";
import { startSummary } from "@/workflows/application/summary";
import { evaluateTechnical, inviteToTechnical } from "@/workflows/application/technical";

/**
 * The application workflow: one run per application, from the moment the candidate applies to
 * the final interview (@xhire/workflows, application.ts). A finite state machine:
 *
 * - The outside world reaches it only through signalWithStart, each event on its own signal
 *   (APPLICATION_SIGNALS), its payload without its name. The state listens for them (`listen`,
 *   state.ts): it parses each payload against its signal's schema, checks it fits, and applies
 *   it, or rejects it, such as a second `assessment-submitted`.
 * - The main loop works out the phase from the state (phase.ts) and runs that phase's work,
 *   or sleeps until an accepted event moves it to another phase. Candidate
 *   analysis comes first; its results go to D1, and it is paid for from the
 *   organisation's credit, waiting until there is enough (billing.ts); each source's summary is then
 *   written in a run of its own, which nothing waits for (summary.ts). The candidate then waits for
 *   the job to advance them, when they are invited to the screening interview while the budget
 *   allows: its plan written, its charge held until the probe finds it over (interview.ts, probe.ts),
 *   when it is evaluated and the charge resolved. Moved on, an assigned assessment invites the candidate and reminds them until they submit,
 *   when its charge is held and their repository archived, then evaluated, or go dormant
 *   (assessment.ts). Once it is evaluated, moving them on holds the technical interview's charge,
 *   packs their repository's HEAD, writes its plan and invites them (technical.ts).
 * - Each idle phase it comes to rest in, it tells its job (job.ts) before it sleeps, once D1 says so.
 *   Work passes in seconds, so resting is where a candidate stands: evaluated, abandoned, or dormant.
 * - Any run can be terminated: a fresh one reads where the application stands from D1 before
 *   anything else (rebuild.ts), and picks up from there. Development's rewinds lean on this: they
 *   end the run, change D1 and start a fresh one.
 * - A sleeping run continues as new when its history grows long, or when a newer build of
 *   the engine is the deployment's target, so no run stays on an old build forever.
 */

/**
 * What a run starts with: the application, and the state the previous run handed on. Unknown, as an
 * older build may have handed on another shape (`readStartingState`).
 */
export type ApplicationRun = ApplicationArgs & { state?: unknown };

/** Continues as new on the newest build, carrying the state. */
const continueOnNewestBuild = makeContinueAsNewFunc<typeof application>({
	initialVersioningBehavior: "AUTO_UPGRADE",
});

export async function application({
	applicationId,
	state: carried,
}: ApplicationRun): Promise<void> {
	const starting = await readStartingState({ applicationId, state: carried });
	const state = ApplicationState.from(starting).listen();
	while (true) {
		const phase = state.determinePhase();
		if (!isIdle(phase)) {
			await findWork(phase)(state);
			continue;
		}
		const rest = state.hasReported(phase) ? sleep : reportPhase;
		await rest(state, phase);
	}
}

/**
 * What the run picks up from: the state handed on at continue-as-new, when it is this build's shape.
 * On a fresh run, or one handed another shape by an older build, where D1 says the application
 * stands. Signals that arrive during the read wait until the run listens, so they apply to the state
 * as it stands.
 */
async function readStartingState({
	applicationId,
	state,
}: ApplicationRun): Promise<ApplicationRunState> {
	const carried = ApplicationRunStateSchema.safeParse(state);
	if (carried.success) return carried.data;
	const dbState = await readApplicationDbState(applicationId);
	// The workflow's clock, which replays the same.
	return rebuildState({ dbState, now: Date.now() });
}

/**
 * Waits until an accepted event moves the run out of its idle phase, or until the state's
 * deadline: the interview's next look, or the assessment's next reminder. Before that,
 * continues as new if Temporal suggests it or a newer build is the target: only an idle run
 * can, with no work half done.
 */
async function sleep(state: ApplicationState, phase: ApplicationIdlePhase): Promise<void> {
	const info = workflowInfo();
	if (info.continueAsNewSuggested || info.targetWorkerDeploymentVersionChanged)
		await continueOnNewestBuild({ applicationId: state.applicationId, state: state.toObject() });
	// Read once, so the null check narrows it for the arithmetic below.
	const deadline = state.deadline;
	// An event may move the deadline without changing the phase: opening the assessment. And a job's
	// fresh run may ask to be told again where this application stands.
	const moved = () =>
		!isSamePhase(state.determinePhase(), phase) ||
		state.deadline !== deadline ||
		!state.hasReported(phase);
	if (deadline === null) return await condition(moved);
	// The workflow's clock, which replays the same. A deadline already past needs no timer.
	const left = deadline - Date.now();
	if (left > 0) {
		const movedInTime = await condition(moved, left);
		if (movedInTime) return;
	}
	state.record("deadline-passed", {});
}

/** What runs a phase's work and records it on the state. */
type Work = (state: ApplicationState) => Promise<void>;

/**
 * Each phase's sub-phases with work, and what runs each: a sub-phase added to ApplicationWorkPhase
 * (@xhire/workflows) without one does not compile.
 */
const WORK: {
	[N in ApplicationWorkPhase["name"]]: Record<
		Extract<ApplicationWorkPhase, { name: N }>["sub"],
		Work
	>;
} = {
	analysis: { reading: analyzeAndCharge },
	screening: {
		inviting: inviteToScreening,
		probing: probeInterview,
		evaluating: evaluateScreening,
		cancelling: cancelInterviewCharge,
	},
	assessment: {
		inviting: inviteToAssessment,
		reminding: remindOfAssessment,
		lapsing: giveUpOnAssessment,
		holding: holdAssessmentCharge,
		pulling: pullAssessment,
		evaluating: evaluateAssessment,
	},
	technical: {
		inviting: inviteToTechnical,
		probing: probeInterview,
		evaluating: evaluateTechnical,
		cancelling: cancelInterviewCharge,
	},
};

/** What runs this phase's work. */
function findWork(phase: ApplicationWorkPhase): Work {
	if (phase.name === "analysis") return WORK.analysis[phase.sub];
	if (phase.name === "screening") return WORK.screening[phase.sub];
	if (phase.name === "assessment") return WORK.assessment[phase.sub];
	return WORK.technical[phase.sub];
}

/** Tells the job the application came to rest in this phase, which D1 already says. */
async function reportPhase(state: ApplicationState, phase: ApplicationIdlePhase): Promise<void> {
	await signalPhaseReached({
		jobId: state.jobId,
		applicationId: state.applicationId,
		phase,
	});
	state.recordPhaseReported(phase);
}

/**
 * The analysis phase: analyzes the candidate, paid for as candidate analysis, starts each source's
 * summary without waiting for it (summary.ts), and records it, flagged when their score raised a flag,
 * which leaves them at a phase with no gate (job/selection.ts). The job's reads filling up since it was
 * released leaves them unread, to be released again, with no summary.
 */
async function analyzeAndCharge(state: ApplicationState): Promise<void> {
	const flagged = await runCharged({
		applicationId: state.applicationId,
		stage: "analysis",
		work: () => analyze(state.applicationId),
	});
	if (flagged === null) return state.record("analysis-refused", {});
	await Promise.all(
		ANALYSIS_SOURCES.map((subject) =>
			startSummary({ applicationId: state.applicationId, subject }),
		),
	);
	state.record(flagged ? "flagged" : "analyzed", {});
}
