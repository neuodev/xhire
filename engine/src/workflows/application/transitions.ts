import type { InterviewEndReason } from "@xhire/common";
import type { ReminderType } from "@xhire/email";
import type { ApplicationSignal, SignalPayload } from "@xhire/workflows";

import type {
	ApplicationStage,
	AssessmentRunState,
	InterviewRunState,
} from "@/workflows/application/state";

/**
 * Every way the application's state can change, as tables of rows: what it must be `from`, `when` it
 * also fits, and what it goes `to`. A row that does not fit changes nothing:
 *
 *   "assessment-submitted": onAssessment({ from: "invited", to: () => ({ status: "holding" }) })
 *     assessment, invited  → assessment, holding
 *     assessment, holding  → does not fit: already submitted
 *     screening, invited   → does not fit: no assessment yet
 *
 * ON_SIGNAL is what the outside world says happened. ON_STEP is what the run itself has just done.
 */

/** A change to the stage: what it becomes, or null when it does not fit, so nothing changes. */
export type Transition<P> = (stage: ApplicationStage, payload: P) => ApplicationStage | null;

/** A payload with nothing in it: the step's name says all that happened. */
type Nothing = Record<string, never>;

/** What the run records of each step it has just done. */
export type StepPayloads = {
	/** Screening has run and its results are saved. */
	screened: Nothing;
	/** The candidate is invited to the stage's interview, its charge held. */
	"interview-invited": { id: string; chargeId: string; expiresAt: number };
	/** No plan could be written, and the charge was cancelled. */
	"interview-uninvited": Nothing;
	/** The invitation ran out, but D1 says the agent had ended it, with a signal that never came. */
	"interview-unheard": { reason: InterviewEndReason };
	/** The interview's end or expiry is recorded, and its charge settled or cancelled. */
	"interview-closed": Nothing;
	/** The state's deadline passed: an invitation ran out, or a reminder is due. */
	"deadline-passed": Nothing;
	/** The assessment is assigned: the candidate is reminded to start it from then. */
	"assessment-invited": { assignedAt: number };
	/** The reminder due, of this type, was sent. */
	"assessment-reminded": { type: ReminderType };
	/** The reminders of this type went unanswered. */
	"assessment-lapsed": { type: ReminderType };
	/** The assessment's charge is held. */
	"assessment-charged": { chargeId: string };
	/** The submitted repository is archived. */
	"assessment-archived": Nothing;
	/** The submission is evaluated, and its charge settled or cancelled. */
	"assessment-evaluated": Nothing;
};

/** A step the run records. */
export type Step = keyof StepPayloads;

/** Each signal's transition, by the signal: one added to the workflow without one does not compile. */
export type SignalTransitions = { [S in ApplicationSignal]: Transition<SignalPayload<S>> };

/** Each step's transition, by the step. */
export type StepTransitions = { [S in Step]: Transition<StepPayloads[S]> };

/** An interview at this status. */
type InterviewAt<S> = Extract<InterviewRunState, { status: S }>;

/** An assessment at this status. */
type AssessmentAt<S> = Extract<AssessmentRunState, { status: S }>;

/** A row of a table: what it must be `from`, `when` it also fits, and what it goes `to`. */
type Row<F, From, To, P> = {
	from: F;
	when?: (current: From, payload: P) => boolean;
	to: (current: From, payload: P) => To;
};

/** Whether the interview is at this status, narrowing it to what that status holds. */
function isInterviewAt<S extends InterviewRunState["status"]>(
	interview: InterviewRunState,
	status: S,
): interview is InterviewAt<S> {
	return interview.status === status;
}

/** Whether the assessment is at this status, narrowing it to what that status holds. */
function isAssessmentAt<S extends AssessmentRunState["status"]>(
	assessment: AssessmentRunState,
	status: S,
): assessment is AssessmentAt<S> {
	return assessment.status === status;
}

/** Whether the stage has this name, narrowing it to what that stage holds. */
function isStage<N extends ApplicationStage["name"]>(
	stage: ApplicationStage,
	name: N,
): stage is Extract<ApplicationStage, { name: N }> {
	return stage.name === name;
}

/** A row on the interview of the stage the application is at, screening or technical. */
function onInterview<S extends InterviewRunState["status"], P>({
	from,
	when = () => true,
	to,
}: Row<S, InterviewAt<S>, InterviewRunState, P>): Transition<P> {
	return (stage, payload) => {
		if (stage.name !== "screening" && stage.name !== "technical") return null;
		const interview = stage.interview;
		if (!isInterviewAt(interview, from)) return null;
		if (!when(interview, payload)) return null;
		return { name: stage.name, interview: to(interview, payload) };
	};
}

/** A row on the assessment, at its stage. */
function onAssessment<S extends AssessmentRunState["status"], P>({
	from,
	when = () => true,
	to,
}: Row<S, AssessmentAt<S>, AssessmentRunState, P>): Transition<P> {
	return (stage, payload) => {
		if (stage.name !== "assessment") return null;
		const assessment = stage.assessment;
		if (!isAssessmentAt(assessment, from)) return null;
		if (!when(assessment, payload)) return null;
		return { name: "assessment", assessment: to(assessment, payload) };
	};
}

/** A row that moves the application on from one stage to the next. */
function leaveStage<N extends ApplicationStage["name"], P>({
	from,
	when = () => true,
	to,
}: Row<N, Extract<ApplicationStage, { name: N }>, ApplicationStage, P>): Transition<P> {
	return (stage, payload) => {
		if (!isStage(stage, from)) return null;
		if (!when(stage, payload)) return null;
		return to(stage, payload);
	};
}

/** The first of these rows that fits: for a change that means something different at each status. */
function firstOf<P>(...rows: readonly Transition<P>[]): Transition<P> {
	return (stage, payload) =>
		rows.reduce<ApplicationStage | null>(
			(found, row) => (found === null ? row(stage, payload) : found),
			null,
		);
}

/** A signal that only starts a run: it fits, and there is nothing left for it to change. */
const keepStage: Transition<unknown> = (stage) => stage;

/** The interview's statuses after which the candidate may move on to the assessment. */
const INTERVIEW_OVER: ReadonlySet<InterviewRunState["status"]> = new Set([
	"uninvited",
	"completed",
	"expired",
]);

/**
 * What each signal does. `applied` and `resume` only start a run, which reads where the application
 * stands from D1. The agent's end must name the interview invited to:
 *   invited, its id, covered → settling, covered
 *   invited, another id      → does not fit
 *   expired, its id          → does not fit
 * Opening counts only the first time, and leaves a dormant candidate dormant, with no more reminders.
 */
export const ON_SIGNAL: SignalTransitions = {
	applied: keepStage,
	resume: keepStage,
	"interview-ended": onInterview({
		from: "invited",
		when: (interview, { interviewId }) => interview.id === interviewId,
		to: (interview, { reason }) => ({
			status: "settling",
			id: interview.id,
			chargeId: interview.chargeId,
			reason,
		}),
	}),
	"assessment-assigned": leaveStage({
		from: "screening",
		when: (stage) => INTERVIEW_OVER.has(stage.interview.status),
		to: () => ({ name: "assessment", assessment: { status: "inviting" } }),
	}),
	"assessment-opened": onAssessment({
		from: "invited",
		when: (assessment) => assessment.type === "start",
		to: (assessment, { openedAt }) => ({
			...assessment,
			type: "submit",
			since: openedAt,
			reminders: 0,
			due: false,
		}),
	}),
	"assessment-submitted": onAssessment({
		from: "invited",
		to: () => ({ status: "holding" }),
	}),
	"technical-assigned": leaveStage({
		from: "assessment",
		when: (stage) => stage.assessment.status === "evaluated",
		to: () => ({ name: "technical", interview: { status: "inviting" } }),
	}),
};

/**
 * What each step the run has just done changes. A reminder of a type the candidate has since moved
 * past, by opening the assessment while it was sent, does not fit:
 *   due, start, "start"           → one more reminder
 *   not due, submit, "start"      → does not fit
 * Closing an interview goes by how it was going:
 *   settling, covered → completed, covered
 *   cancelling        → expired
 */
export const ON_STEP: StepTransitions = {
	screened: leaveStage({
		from: "analysis",
		to: () => ({ name: "screening", interview: { status: "inviting" } }),
	}),
	"interview-invited": onInterview({
		from: "inviting",
		to: (_, { id, chargeId, expiresAt }) => ({ status: "invited", id, chargeId, expiresAt }),
	}),
	"interview-uninvited": onInterview({
		from: "inviting",
		to: () => ({ status: "uninvited" }),
	}),
	"interview-unheard": onInterview({
		from: "cancelling",
		to: (interview, { reason }) => ({
			status: "settling",
			id: interview.id,
			chargeId: interview.chargeId,
			reason,
		}),
	}),
	"interview-closed": firstOf(
		onInterview({
			from: "settling",
			to: (interview) => ({ status: "completed", id: interview.id, reason: interview.reason }),
		}),
		onInterview({
			from: "cancelling",
			to: (interview) => ({ status: "expired", id: interview.id }),
		}),
	),
	"deadline-passed": firstOf(
		onInterview({
			from: "invited",
			to: (interview) => ({
				status: "cancelling",
				id: interview.id,
				chargeId: interview.chargeId,
			}),
		}),
		onAssessment({
			from: "invited",
			when: (assessment) => !assessment.dormant,
			to: (assessment) => ({ ...assessment, due: true }),
		}),
	),
	"assessment-invited": onAssessment({
		from: "inviting",
		to: (_, { assignedAt }) => ({
			status: "invited",
			type: "start",
			since: assignedAt,
			reminders: 0,
			due: false,
			dormant: false,
		}),
	}),
	"assessment-reminded": onAssessment({
		from: "invited",
		when: (assessment, { type }) => assessment.due && assessment.type === type,
		to: (assessment) => ({ ...assessment, reminders: assessment.reminders + 1, due: false }),
	}),
	"assessment-lapsed": onAssessment({
		from: "invited",
		when: (assessment, { type }) => assessment.due && assessment.type === type,
		to: (assessment) => ({ ...assessment, due: false, dormant: true }),
	}),
	"assessment-charged": onAssessment({
		from: "holding",
		to: (_, { chargeId }) => ({ status: "archiving", chargeId }),
	}),
	"assessment-archived": onAssessment({
		from: "archiving",
		to: (assessment) => ({ status: "evaluating", chargeId: assessment.chargeId }),
	}),
	"assessment-evaluated": onAssessment({
		from: "evaluating",
		to: () => ({ status: "evaluated" }),
	}),
};
