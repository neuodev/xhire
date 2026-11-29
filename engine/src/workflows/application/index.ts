import { condition, makeContinueAsNewFunc, workflowInfo } from "@temporalio/workflow";
import type { ApplicantStanding } from "@xhire/db/schemas";
import type { ApplicationArgs, ApplicationIdlePhase, ApplicationWorkPhase } from "@xhire/workflows";
import {
	readApplicationDbState,
	saveProgress,
	signalPhaseReached,
} from "@/workflows/application/activities";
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
import { readStanding } from "@/workflows/application/standing";
import {
	type ApplicationRunState,
	ApplicationRunStateSchema,
	ApplicationState,
} from "@/workflows/application/state";
import { startAnalysisSummaries } from "@/workflows/application/summary";
import { evaluateTechnical, inviteToTechnical } from "@/workflows/application/technical";
import { renderInterviewVideo } from "@/workflows/application/video";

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
 *   organisation's credit, waiting until there is enough (billing.ts). The candidate then waits for
 *   the job to advance them, when they are invited to the screening interview while the budget
 *   allows: its plan written, its charge held until the probe finds it over (interview.ts, probe.ts),
 *   when it is evaluated and the charge resolved, then its final video built from its recordings
 *   (video.ts). Moved on, an assigned assessment invites the candidate and reminds them until they
 *   submit, when its charge is held and their repository archived, then evaluated, or go dormant
 *   (assessment.ts). Once it is evaluated, moving them on holds the technical interview's charge,
 *   packs their repository's HEAD, writes its plan and invites them (technical.ts).
 * - The moment a stage's results are recorded (analysis paid for, an interview or the assessment
 *   evaluated), its summaries for the recruiter are started, each in a workflow of its own that the run
 *   goes on without (summary.ts): a summary answered in a batch takes up to a day, which the candidate
 *   never waits on.
 * - Each change of where it stands is saved to D1 (`saveStanding`), which its job's applicants list reads.
 * - Each idle phase it comes to rest in, it tells its job (job.ts) before it sleeps, once D1 says so.
 *   Most work passes in seconds, so resting is where a candidate stands: evaluated, abandoned, or
 *   dormant. A video takes longer, and the job does not hear of the candidate until it is built.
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

/**
 * The workflow itself: picks up where the application stands, then forever works out its phase and
 * does what that phase asks. It only ever ends by continuing as new, or by being terminated:
 *   screening, inviting → its work, then round again
 *   screening, invited, not yet told to the job → tells the job, then round again
 *   screening, invited, told to the job → sleeps until something moves it
 */
export async function application({
	applicationId,
	state: carried,
}: ApplicationRun): Promise<void> {
	const starting = await readStartingState({ applicationId, state: carried });
	const state = ApplicationState.from(starting).listen();
	let saved: ApplicantStanding | null = null;
	while (true) {
		saved = await saveStanding(state, saved);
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
 * Saves where the application stands when it has moved, and gives what D1 now holds. Each run saves
 * it once on starting, as what the last one held may not be there:
 *   nothing saved yet                → saved
 *   saved screening, invited; same   → left
 *   saved screening, invited; started → saved
 */
async function saveStanding(
	state: ApplicationState,
	saved: ApplicantStanding | null,
): Promise<ApplicantStanding> {
	const standing = readStanding(state.stage);
	if (saved?.stage === standing.stage && saved.state === standing.state) return saved;
	await saveProgress(state.applicationId, standing);
	return standing;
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

	/** Rebuilt from D1, as of the workflow's clock, which replays the same. */
	const dbState = await readApplicationDbState(applicationId);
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

	/** Read once, so the null check narrows it for the arithmetic below. */
	const deadline = state.deadline;

	/**
	 * What ends the sleep. An event may move the deadline without changing the phase: opening the
	 * assessment. And a job's fresh run may ask to be told again where this application stands.
	 */
	const moved = () =>
		!isSamePhase(state.determinePhase(), phase) ||
		state.deadline !== deadline ||
		!state.hasReported(phase);
	if (deadline === null) return await condition(moved);

	/**
	 * What is left of the deadline, on the workflow's clock, which replays the same. One already past
	 * needs no timer: deadline 1000 at 1500 → −500, recorded at once; at 400 → 600 ms to wait.
	 */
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
		rendering: renderInterviewVideo,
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
		rendering: renderInterviewVideo,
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
 * summary (summary.ts), and records it, flagged when their score raised a flag, which leaves them at a
 * phase with no gate (job/selection.ts). The job's reads filling up since it was released leaves them
 * unread, to be released again, with nothing read to summarise.
 */
async function analyzeAndCharge(state: ApplicationState): Promise<void> {
	const flagged = await runCharged({
		applicationId: state.applicationId,
		stage: "analysis",
		work: () => analyze(state.applicationId),
	});
	if (flagged === null) return state.record("analysis-refused", {});
	await startAnalysisSummaries(state.applicationId);
	state.record(flagged ? "flagged" : "analyzed", {});
}
