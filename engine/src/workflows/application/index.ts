import {
	condition,
	defineSignal,
	log,
	makeContinueAsNewFunc,
	setHandler,
	workflowInfo,
} from "@temporalio/workflow";
import { APPLICATION_SIGNAL, type ApplicationArgs, ApplicationEventSchema } from "@xhire/workflows";

import {
	archiveAssessment,
	evaluateAssessment,
	giveUpOnAssessment,
	holdAssessmentCharge,
	inviteToAssessment,
	remindOfAssessment,
} from "@/workflows/application/assessment";
import { charged } from "@/workflows/application/billing";
import { complete, invite, lapse } from "@/workflows/application/interview";
import { type IdlePhase, isIdle, phaseOf, type WorkPhase } from "@/workflows/application/phase";
import { screen } from "@/workflows/application/screening";
import { type ApplicationRunState, ApplicationState } from "@/workflows/application/state";

/**
 * The application workflow: one run per application, from the moment the candidate applies to
 * the final interview (@xhire/workflows, application.ts). A finite state machine:
 *
 * - The outside world reaches it only through signalWithStart on APPLICATION_SIGNAL. The
 *   signal handler checks the event against the state and applies it, or rejects one that
 *   does not fit, such as a second `applied` (state.ts).
 * - The main loop works out the phase from the state (phase.ts) and runs that phase's work,
 *   or sleeps until an accepted event moves it to another phase. Screening, the candidate
 *   analysis stage, comes first; its results go to D1, and it is paid for from the
 *   organisation's credit, waiting until there is enough (billing.ts). Then every screened
 *   candidate is invited to the screening interview while the budget allows: its plan written,
 *   its charge held until the agent ends it or the invitation runs out (interview.ts). Once it
 *   is over, an assigned assessment invites the candidate and reminds them until they submit,
 *   when its charge is held and their repository archived, then evaluated, or go dormant
 *   (assessment.ts).
 *   Development's rewinds start a fresh run with `reset` rather than `applied`: to candidate
 *   analysis it screens, as `applied` would; to the screening interview, screened already, it
 *   goes straight to inviting (state.ts). Rewinding after the screening interview's plan starts
 *   it with `interview-reopened` instead: invited already, it waits for the call.
 * - A sleeping run continues as new when its history grows long, or when a newer build of
 *   the engine is the deployment's target, so no run stays on an old build forever.
 */

const applicationSignal = defineSignal<[unknown]>(APPLICATION_SIGNAL);

/** What a run starts with: the application, and the state the previous run handed on. */
export type ApplicationRun = ApplicationArgs & { state?: ApplicationRunState };

/** Continues as new on the newest build, carrying the state. */
const continueOnNewestBuild = makeContinueAsNewFunc<typeof application>({
	initialVersioningBehavior: "AUTO_UPGRADE",
});

export async function application({
	applicationId,
	state: carried,
}: ApplicationRun): Promise<void> {
	const state = carried ? ApplicationState.from(carried) : ApplicationState.initial(applicationId);

	setHandlers(state);

	while (true) {
		const phase = phaseOf(state);
		if (isIdle(phase)) {
			await sleep(state, phase);
			continue;
		}
		await WORK[phase](state);
	}
}

/**
 * Wires the signals to the state. A handler applies the event when it fits the state, and
 * logs and drops it otherwise: an event the workflow does not know, or one that changes
 * nothing, such as a second `applied`.
 */
function setHandlers(state: ApplicationState): void {
	setHandler(applicationSignal, (input) => {
		const event = ApplicationEventSchema.safeParse(input);
		if (!event.success) {
			log.warn("Rejected an event the workflow does not know", { input });
			return;
		}
		if (!state.apply(event.data))
			log.info("Rejected an event that does not fit the application's state", {
				event: event.data,
				state: state.toObject(),
			});
	});
}

/**
 * Waits until an accepted event moves the run out of its idle phase, or until the state's
 * deadline: the interview's invitation running out, or the assessment's next reminder. Before that,
 * continues as new if Temporal suggests it or a newer build is the target: only an idle run
 * can, with no work half done.
 */
async function sleep(state: ApplicationState, phase: IdlePhase): Promise<void> {
	const info = workflowInfo();
	if (info.continueAsNewSuggested || info.targetWorkerDeploymentVersionChanged)
		await continueOnNewestBuild({ applicationId: state.applicationId, state: state.toObject() });
	// Read once, so the null check narrows it for the arithmetic below.
	const deadline = state.deadline;
	// An event may move the deadline without changing the phase: opening the assessment.
	const moved = () => phaseOf(state) !== phase || state.deadline !== deadline;
	if (deadline === null) return await condition(moved);
	// The workflow's clock, which replays the same. A deadline already past needs no timer.
	const left = deadline - Date.now();
	if (left > 0 && (await condition(moved, left))) return;
	state.markDeadlinePassed();
}

/** Each phase with work, and what runs it and records it on the state. */
const WORK: Record<WorkPhase, (state: ApplicationState) => Promise<void>> = {
	screening: screenPaid,
	inviting: invite,
	"ending-interview": complete,
	"expiring-interview": lapse,
	"inviting-to-assessment": inviteToAssessment,
	reminding: remindOfAssessment,
	"marking-dormant": giveUpOnAssessment,
	"holding-assessment-charge": holdAssessmentCharge,
	"archiving-assessment": archiveAssessment,
	"evaluating-assessment": evaluateAssessment,
};

/** The screening phase: screens the candidate, paid for as candidate analysis, and records it. */
async function screenPaid(state: ApplicationState): Promise<void> {
	await charged({
		applicationId: state.applicationId,
		stage: "candidate-analysis",
		work: () => screen(state.applicationId),
	});
	state.markScreened();
}
