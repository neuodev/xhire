import type { InterviewEndReason, InterviewId, TransactionId } from "@xhire/common";
import type { InterviewRest } from "@xhire/db/schemas";
import type { ReminderType } from "@xhire/email";
import type { ApplicationSignal, SignalPayload } from "@xhire/workflows";

import { isSamePhase } from "@/workflows/application/phase";
import {
	type ApplicationRunState,
	type ApplicationStageState,
	type AssessmentRunState,
	type InterviewRunState,
	isLiveInterview,
	type LiveInterview,
} from "@/workflows/application/state";

/**
 * Every way the application's state can change, as tables of rows: what it must be `from`, `when` it
 * also fits, and the `change` to make, which just edits a draft (`move` in state.ts hands it, and Immer
 * makes the new state of it). A row that does not fit changes nothing:
 *
 *   "assessment-submitted": buildAssessmentRow({
 *     from: "invited",
 *     change: ({ stage }) => { stage.assessment = { status: "pulling" }; },
 *   })
 *     assessment, invited  → assessment, pulling
 *     assessment, pulling  → does not fit: already submitted
 *     screening, invited   → does not fit: no assessment yet
 *
 * ON_SIGNAL is what the outside world says happened. ON_STEP is what the run itself has just done.
 */

/** A change to a draft of the state, and whether it fit: one that does not, changes nothing. */
export type Transition<P> = (data: ApplicationRunState, payload: P) => boolean;

/** A payload with nothing in it: the step's name says all that happened. */
type Nothing = Record<string, never>;

/** What the run records of each step it has just done. */
export type StepPayloads = {
	/** The candidate's sources are read, the results saved, and candidate analysis paid for. */
	analyzed: Nothing;
	/** The same, and their score raised a flag, so the job has no gate for them. */
	flagged: Nothing;
	/** Each source's summary is written, or given up on. */
	"analysis-summarized": Nothing;
	/** The job's reads filled up since it was released, so nothing was read or paid for. */
	"analysis-refused": Nothing;
	/** The candidate is invited to the stage's interview. */
	"interview-invited": { id: InterviewId; lookAt: number };
	/** No plan could be written, so the candidate was not invited. */
	"interview-uninvited": Nothing;
	/** A look at the interview begins: anything saying to look from now on is one it may miss. */
	"interview-look-began": Nothing;
	/** A look at the interview found it not over, and says when to look next. */
	"interview-looked": {
		/** Whether its first question has begun. */
		started: boolean;
		/** The invitation's reminders sent, with any this look sent. */
		reminderCount: number;
		/** The follow-ups sent, with any this look sent. */
		followUpCount: number;
		/** When to look next, in ms since the epoch. */
		lookAt: number;
		/** When the room first could not be read; null if it could. */
		unknownSince: number | null;
	};
	/** A look found it over: the end is to record, then it is to evaluate. */
	"interview-ended": {
		reason: InterviewEndReason;
		/** When the look found it over, in ms since the epoch. */
		endedAt: number;
	};
	/** The interview's evaluation is done, or could not be, and this is where it rests. */
	"interview-evaluated": { rest: InterviewRest };
	/** The interview's summary is written, or given up on. */
	"interview-summarized": Nothing;
	/** A look found they never reached a question in time: its charge is to cancel. */
	"interview-lapsed": Nothing;
	/** The charge of an interview they never reached a question in is cancelled. */
	"interview-closed": Nothing;
	/** The interview's final video is built, or given up on. */
	"interview-rendered": Nothing;
	/** The state's deadline passed: a look at the interview, or a reminder, is due. */
	"deadline-passed": Nothing;
	/** The assessment is assigned: the candidate is reminded to start it from then. */
	"assessment-invited": { assignedAt: number };
	/** The reminder due, of this type, was sent. */
	"assessment-reminded": { type: ReminderType };
	/** The reminders of this type went unanswered. */
	"assessment-lapsed": { type: ReminderType };
	/** The assessment's charge is held, the job having released the submission. */
	"assessment-charged": { chargeId: TransactionId };
	/** The assessment's seats filled up since the job released it: it goes back to waiting, unpaid. */
	"assessment-refused": Nothing;
	/** The receipt is emailed and the submitted repository archived. */
	"assessment-pulled": Nothing;
	/** The submission is evaluated, and its charge settled or cancelled. */
	"assessment-evaluated": Nothing;
	/** The submission's summary is written, or given up on. */
	"assessment-summarized": Nothing;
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

/** A stage of this name, narrowed to what that stage holds. */
type StageNamed<N> = Extract<ApplicationStageState, { name: N }>;

/** A row of a table: what it must be `from`, `when` it also fits, and the `change` to make. */
type Row<F, From, P, Edit> = {
	/** What it must be at: a status, or a stage. */
	from: F;
	/** What else must hold for it to fit; anything does when left out. */
	when?: (current: From, payload: P) => boolean;
	/** The edit it makes once it fits. */
	change: Edit;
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
function isStage<N extends ApplicationStageState["name"]>(
	stage: ApplicationStageState,
	name: N,
): stage is StageNamed<N> {
	return stage.name === name;
}

/** A row on the interview of the stage the application is at, screening or technical. */
function buildInterviewRow<S extends InterviewRunState["status"], P>({
	from,
	when = () => true,
	change,
}: Row<
	S,
	InterviewAt<S>,
	P,
	(row: {
		stage: StageNamed<"screening" | "technical">;
		interview: InterviewAt<S>;
		payload: P;
	}) => void
>): Transition<P> {
	return (data, payload) => {
		const stage = data.stage;
		if (stage.name !== "screening" && stage.name !== "technical") return false;
		const interview = stage.interview;
		if (!isInterviewAt(interview, from)) return false;
		if (!when(interview, payload)) return false;
		change({ stage, interview, payload });
		return true;
	};
}

/** A row on the interview of the stage the application is at, while it is not over. */
function buildLiveInterviewRow<P>({
	when = () => true,
	change,
}: Omit<
	Row<
		never,
		LiveInterview,
		P,
		(row: {
			stage: StageNamed<"screening" | "technical">;
			interview: LiveInterview;
			payload: P;
		}) => void
	>,
	"from"
>): Transition<P> {
	return (data, payload) => {
		const stage = data.stage;
		if (stage.name !== "screening" && stage.name !== "technical") return false;
		const interview = stage.interview;
		if (!isLiveInterview(interview)) return false;
		if (!when(interview, payload)) return false;
		change({ stage, interview, payload });
		return true;
	};
}

/** A row on the assessment, at its stage. */
function buildAssessmentRow<S extends AssessmentRunState["status"], P>({
	from,
	when = () => true,
	change,
}: Row<
	S,
	AssessmentAt<S>,
	P,
	(row: { stage: StageNamed<"assessment">; assessment: AssessmentAt<S>; payload: P }) => void
>): Transition<P> {
	return (data, payload) => {
		const stage = data.stage;
		if (stage.name !== "assessment") return false;
		const assessment = stage.assessment;
		if (!isAssessmentAt(assessment, from)) return false;
		if (!when(assessment, payload)) return false;
		change({ stage, assessment, payload });
		return true;
	};
}

/** A row that moves the application on from one stage to the next. */
function leaveStage<N extends ApplicationStageState["name"], P>({
	from,
	when = () => true,
	change,
}: Row<N, StageNamed<N>, P, (data: ApplicationRunState) => void>): Transition<P> {
	return (data, payload) => {
		const stage = data.stage;
		if (!isStage(stage, from)) return false;
		if (!when(stage, payload)) return false;
		change(data);
		return true;
	};
}

/** The first of these rows that fits: for a change that means something different at each status. */
function applyFirstFit<P>(...rows: readonly Transition<P>[]): Transition<P> {
	return (data, payload) => rows.some((row) => row(data, payload));
}

/** A signal that only starts a run: it fits, and there is nothing left for it to change. */
const acceptSignal: Transition<unknown> = () => true;

/** The job asked where the application stands, so it is told again, whatever it was told last. */
const forgetReported: Transition<unknown> = (data) => {
	data.lastReportedPhase = null;
	return true;
};

/** The interview's statuses after which the candidate may move on to the assessment. */
const INTERVIEW_OVER: ReadonlySet<InterviewRunState["status"]> = new Set([
	"uninvited",
	"evaluated",
	"abandoned",
	"completed",
	"dormant",
]);

/**
 * What each signal does. `applied` and `resume` only start a run, which reads where the application
 * stands from D1; `applied` also releases one left unread again, and at any other phase makes the
 * application report once more, to a job's fresh run. `advance` moves on only a candidate waiting at the
 * phase it names:
 *   at analysis, analyzed;    from analysis, analyzed    → screening, inviting
 *   at screening, dormant;    from screening, dormant    → assessment, inviting
 *   at assessment, submitted; from assessment, submitted → assessment, holding: released to be evaluated
 *   at assessment, evaluated; from assessment, evaluated → technical, inviting
 *   at analysis, reading;    from analysis, analyzed    → does not fit: not analyzed yet
 *   at analysis, flagged;     from analysis, flagged     → does not fit: their score raised a flag
 *   at screening, inviting;   from analysis, analyzed    → does not fit: already advanced
 *   at screening, invited;    from screening, invited    → does not fit: the call is not over
 * Being told to look at the interview must name the one being followed:
 *   invited or started, its id → a look is due, and another after any under way
 *   invited, another id        → does not fit
 *   dormant, its id            → does not fit
 * Opening counts only the first time, and leaves a dormant candidate dormant, with no more reminders.
 */
export const ON_SIGNAL: SignalTransitions = {
	applied: applyFirstFit(
		leaveStage({
			from: "analysis",
			when: (stage) => stage.status === "unread",
			change: (data) => {
				data.stage = { name: "analysis", status: "reading" };
			},
		}),
		forgetReported,
	),
	resume: acceptSignal,
	advance: applyFirstFit(
		leaveStage({
			from: "analysis",
			when: (stage, { from }) =>
				stage.status === "analyzed" && isSamePhase(from, { name: "analysis", sub: stage.status }),
			change: (data) => {
				data.stage = { name: "screening", interview: { status: "inviting" } };
			},
		}),
		leaveStage({
			from: "screening",
			when: (stage, { from }) =>
				INTERVIEW_OVER.has(stage.interview.status) &&
				isSamePhase(from, { name: "screening", sub: stage.interview.status }),
			change: (data) => {
				data.stage = { name: "assessment", assessment: { status: "inviting" } };
			},
		}),
		leaveStage({
			from: "assessment",
			when: (stage, { from }) =>
				stage.assessment.status === "evaluated" &&
				isSamePhase(from, { name: "assessment", sub: stage.assessment.status }),
			change: (data) => {
				data.stage = { name: "technical", interview: { status: "inviting" } };
			},
		}),
		buildAssessmentRow({
			from: "submitted",
			when: (_assessment, { from }) => isSamePhase(from, { name: "assessment", sub: "submitted" }),
			change: ({ stage }) => {
				stage.assessment = { status: "holding" };
			},
		}),
	),
	"interview-changed": buildLiveInterviewRow({
		when: (interview, { interviewId }) => interview.id === interviewId,
		change: ({ interview }) => {
			interview.due = true;
			interview.again = true;
		},
	}),
	"assessment-opened": buildAssessmentRow({
		from: "invited",
		when: (assessment) => assessment.type === "start",
		change: ({ assessment, payload }) => {
			assessment.type = "submit";
			assessment.since = payload.openedAt;
			assessment.reminderCount = 0;
			assessment.due = false;
		},
	}),
	"assessment-submitted": buildAssessmentRow({
		from: "invited",
		change: ({ stage }) => {
			stage.assessment = { status: "pulling" };
		},
	}),
};

/**
 * What each step the run has just done changes. Analysis, once read and paid for, writes its summaries
 * before it rests where its score says:
 *   reading, analyzed           → summarizing, rest analyzed
 *   summarizing, rest analyzed  → analyzed
 *   summarizing, rest flagged   → flagged
 * The assessment, once evaluated, writes its summary before it rests:
 *   evaluating   → summarizing → evaluated
 * A reminder of a type the candidate has since moved past, by opening the assessment while it was
 * sent, does not fit:
 *   due, start, "start"           → one more reminder
 *   not due, submit, "start"      → does not fit
 * An interview that ended, of either kind, is to evaluate:
 *   started, covered  → evaluating, covered
 * Closing one they never reached a question in leaves it dormant:
 *   cancelling        → dormant
 * The evaluation says where it rests (determineInterviewRest in @xhire/db), once its summary is written
 * and its video built:
 *   evaluating, covered, rest evaluated  → summarizing, covered, rest evaluated
 *   invited, rest evaluated              → does not fit
 *   summarizing, covered, rest evaluated → rendering, covered, rest evaluated
 * Its video comes last, as only a call that was held has one:
 *   rendering, covered, rest evaluated   → evaluated, covered
 * A look found the interview not over, so the next is set; the one after, at once, if something said to
 * look while this one was under way:
 *   invited, not started, lookAt day 2  → invited, not due
 *   invited, started, told during it    → started, due
 */
export const ON_STEP: StepTransitions = {
	analyzed: leaveStage({
		from: "analysis",
		when: (stage) => stage.status === "reading",
		change: (data) => {
			data.stage = { name: "analysis", status: "summarizing", rest: "analyzed" };
		},
	}),
	flagged: leaveStage({
		from: "analysis",
		when: (stage) => stage.status === "reading",
		change: (data) => {
			data.stage = { name: "analysis", status: "summarizing", rest: "flagged" };
		},
	}),
	"analysis-summarized": applyFirstFit(
		leaveStage({
			from: "analysis",
			when: (stage) => stage.status === "summarizing" && stage.rest === "analyzed",
			change: (data) => {
				data.stage = { name: "analysis", status: "analyzed" };
			},
		}),
		leaveStage({
			from: "analysis",
			when: (stage) => stage.status === "summarizing" && stage.rest === "flagged",
			change: (data) => {
				data.stage = { name: "analysis", status: "flagged" };
			},
		}),
	),
	"analysis-refused": leaveStage({
		from: "analysis",
		when: (stage) => stage.status === "reading",
		change: (data) => {
			data.stage = { name: "analysis", status: "unread" };
		},
	}),
	"interview-invited": buildInterviewRow({
		from: "inviting",
		change: ({ stage, payload }) => {
			stage.interview = {
				status: "invited",
				id: payload.id,
				reminderCount: 0,
				followUpCount: 0,
				lookAt: payload.lookAt,
				due: false,
				again: false,
				unknownSince: null,
			};
		},
	}),
	"interview-uninvited": buildInterviewRow({
		from: "inviting",
		change: ({ stage }) => {
			stage.interview = { status: "uninvited" };
		},
	}),
	"interview-look-began": buildLiveInterviewRow({
		change: ({ interview }) => {
			interview.again = false;
		},
	}),
	"interview-looked": buildLiveInterviewRow({
		change: ({ stage, interview, payload }) => {
			stage.interview = {
				status: payload.started ? "started" : "invited",
				id: interview.id,
				reminderCount: payload.reminderCount,
				followUpCount: payload.followUpCount,
				lookAt: payload.lookAt,
				due: interview.again,
				again: false,
				unknownSince: payload.unknownSince,
			};
		},
	}),
	"interview-ended": buildLiveInterviewRow({
		change: ({ stage, interview, payload }) => {
			stage.interview = {
				status: "evaluating",
				id: interview.id,
				reason: payload.reason,
				since: payload.endedAt,
			};
		},
	}),
	"interview-evaluated": buildInterviewRow({
		from: "evaluating",
		change: ({ stage, interview, payload }) => {
			stage.interview = {
				status: "summarizing",
				id: interview.id,
				reason: interview.reason,
				rest: payload.rest,
			};
		},
	}),
	"interview-summarized": buildInterviewRow({
		from: "summarizing",
		change: ({ stage, interview }) => {
			stage.interview = {
				status: "rendering",
				id: interview.id,
				reason: interview.reason,
				rest: interview.rest,
			};
		},
	}),
	"interview-lapsed": buildLiveInterviewRow({
		change: ({ stage, interview }) => {
			stage.interview = { status: "cancelling", id: interview.id };
		},
	}),
	"interview-closed": buildInterviewRow({
		from: "cancelling",
		change: ({ stage, interview }) => {
			stage.interview = { status: "dormant", id: interview.id };
		},
	}),
	"interview-rendered": buildInterviewRow({
		from: "rendering",
		change: ({ stage, interview }) => {
			stage.interview = { status: interview.rest, id: interview.id, reason: interview.reason };
		},
	}),
	"deadline-passed": applyFirstFit(
		buildLiveInterviewRow({
			change: ({ interview }) => {
				interview.due = true;
			},
		}),
		buildAssessmentRow({
			from: "invited",
			when: (assessment) => !assessment.dormant,
			change: ({ assessment }) => {
				assessment.due = true;
			},
		}),
	),
	"assessment-invited": buildAssessmentRow({
		from: "inviting",
		change: ({ stage, payload }) => {
			stage.assessment = {
				status: "invited",
				type: "start",
				since: payload.assignedAt,
				reminderCount: 0,
				due: false,
				dormant: false,
			};
		},
	}),
	"assessment-reminded": buildAssessmentRow({
		from: "invited",
		when: (assessment, { type }) => assessment.due && assessment.type === type,
		change: ({ assessment }) => {
			assessment.reminderCount += 1;
			assessment.due = false;
		},
	}),
	"assessment-lapsed": buildAssessmentRow({
		from: "invited",
		when: (assessment, { type }) => assessment.due && assessment.type === type,
		change: ({ assessment }) => {
			assessment.due = false;
			assessment.dormant = true;
		},
	}),
	"assessment-charged": buildAssessmentRow({
		from: "holding",
		change: ({ stage, payload }) => {
			stage.assessment = { status: "evaluating", chargeId: payload.chargeId };
		},
	}),
	"assessment-refused": buildAssessmentRow({
		from: "holding",
		change: ({ stage }) => {
			stage.assessment = { status: "submitted" };
		},
	}),
	"assessment-pulled": buildAssessmentRow({
		from: "pulling",
		change: ({ stage }) => {
			stage.assessment = { status: "submitted" };
		},
	}),
	"assessment-evaluated": buildAssessmentRow({
		from: "evaluating",
		change: ({ stage }) => {
			stage.assessment = { status: "summarizing" };
		},
	}),
	"assessment-summarized": buildAssessmentRow({
		from: "summarizing",
		change: ({ stage }) => {
			stage.assessment = { status: "evaluated" };
		},
	}),
};
