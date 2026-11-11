import {
	ApplicationIdSchema,
	asTransactionId,
	InterviewIdSchema,
	JobIdSchema,
} from "@xhire/common";
import { APPLICATION_SIGNALS } from "@xhire/workflows";
import { describe, expect, it } from "vitest";

import {
	ApplicationRunStateSchema,
	ApplicationState,
	MAX_REMINDERS,
	REMINDER_INTERVAL_MS,
} from "@/workflows/application/state";

const applicationId = ApplicationIdSchema.parse("0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90");
const jobId = JobIdSchema.parse("7c9e6679-7425-40de-944b-e07fc1f90ae7");
const interviewId = InterviewIdSchema.parse("7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c");
const chargeId = asTransactionId("3e2d1c0b-8a9f-4e7d-9c6b-5a4f3e2d1c0b");

/** When a look found the interview over, in ms since the epoch. */
const ENDED_AT = 5_000;

/** The job releasing a submission to be evaluated. */
const FROM_SUBMITTED = { from: { name: "assessment", sub: "submitted" } } as const;

/** An interview no run here was invited to. */
const OTHER_INTERVIEW = InterviewIdSchema.parse("3e2d1c0b-8a9f-4e7d-9c6b-5a4f3e2d1c0b");

/** When an invited interview is first looked at: two days from the epoch, in ms. */
const LOOK_AT = 172_800_000;

/** The advances the job sends, each naming the phase it saw the candidate at. */
const FROM_ANALYZED = { from: { name: "analysis", sub: "analyzed" } } as const;
const FROM_SCREENED = { from: { name: "screening", sub: "evaluated" } } as const;
const FROM_EVALUATED = { from: { name: "assessment", sub: "evaluated" } } as const;

/** A state at the first stage: the candidate is being read. */
function buildStateInAnalysis(): ApplicationState {
	return ApplicationState.from({
		applicationId,
		jobId,
		stage: { name: "analysis", status: "reading" },
		lastReportedPhase: null,
	});
}

/** A state analyzed and invited to the interview. */
function buildInvitedState(): ApplicationState {
	const state = buildStateInAnalysis();
	state.record("analyzed", {});
	state.record("analysis-summarized", {});
	state.apply("advance", FROM_ANALYZED);
	state.record("interview-invited", { id: interviewId, lookAt: LOOK_AT });
	return state;
}

/** A look that found the interview not over, as `interview-looked` records it. */
const LOOKED = {
	started: false,
	reminderCount: 0,
	followUpCount: 0,
	lookAt: LOOK_AT,
	unknownSince: null,
};

describe("ApplicationRunStateSchema", () => {
	it("reads what a run hands on, at every stage", () => {
		const state = buildInvitedState();

		expect(ApplicationRunStateSchema.parse(state.toObject())).toEqual(state.toObject());
		expect(ApplicationRunStateSchema.parse(buildStateInAnalysis().toObject())).toEqual({
			applicationId,
			jobId,
			stage: { name: "analysis", status: "reading" },
			lastReportedPhase: null,
		});
	});

	it("refuses the shape an older build handed on, nothing at all, and anything extra", () => {
		const older = { applicationId, applied: true, screened: true, interview: null };

		expect(ApplicationRunStateSchema.safeParse(older).success).toBe(false);
		expect(ApplicationRunStateSchema.safeParse(undefined).success).toBe(false);
		expect(
			ApplicationRunStateSchema.safeParse({
				applicationId,
				jobId,
				stage: { name: "analysis", status: "reading" },
				lastReportedPhase: null,
				applied: true,
			}).success,
		).toBe(false);
	});

	it("refuses an assessment that still says `line`, as an older build's does", () => {
		const stage = {
			name: "assessment",
			assessment: {
				status: "invited",
				line: "start",
				since: 1,
				reminderCount: 0,
				due: false,
				dormant: false,
			},
		};
		const handed = { applicationId, jobId, stage, lastReportedPhase: null };

		expect(ApplicationRunStateSchema.safeParse(handed).success).toBe(false);
	});

	it("refuses a stage that lacks what it needs", () => {
		const stage = { name: "screening" };
		const handed = { applicationId, jobId, stage, lastReportedPhase: null };

		expect(ApplicationRunStateSchema.safeParse(handed).success).toBe(false);
	});

	/** Whether a run may hand on this interview at this stage. */
	function readsInterview(name: "screening" | "technical", interview: object): boolean {
		const stage = { name, interview };
		return ApplicationRunStateSchema.safeParse({
			applicationId,
			jobId,
			stage,
			lastReportedPhase: null,
		}).success;
	}

	it("takes an evaluation's states for either interview", () => {
		const ending = { id: interviewId, since: ENDED_AT, reason: "covered" };
		const ended = { id: interviewId, reason: "covered" };

		for (const name of ["screening", "technical"] as const) {
			expect(readsInterview(name, { status: "evaluating", ...ending })).toBe(true);
			expect(readsInterview(name, { status: "evaluated", ...ended })).toBe(true);
			expect(readsInterview(name, { status: "abandoned", ...ended })).toBe(true);
		}
	});

	it("refuses settling for either interview, so an older build's technical one is rebuilt from D1", () => {
		const ending = { id: interviewId, chargeId, reason: "covered" };

		expect(readsInterview("technical", { status: "settling", ...ending })).toBe(false);
		expect(readsInterview("screening", { status: "settling", ...ending })).toBe(false);
	});
});

describe("ApplicationState", () => {
	it("hands the next run everything it knows", () => {
		const state = buildInvitedState();

		expect(ApplicationState.from(state.toObject()).toObject()).toEqual(state.toObject());
	});

	it("rests unread when its stage is full, and reads again only when released", () => {
		const state = ApplicationState.from({
			applicationId,
			jobId,
			stage: { name: "analysis", status: "reading" },
			lastReportedPhase: null,
		});

		state.record("analysis-refused", {});
		expect(state.determinePhase()).toEqual({ name: "analysis", sub: "unread" });

		expect(state.apply("applied", {})).toBe(true);
		expect(state.determinePhase()).toEqual({ name: "analysis", sub: "reading" });

		expect(state.apply("applied", {})).toBe(true);
		expect(state.determinePhase()).toEqual({ name: "analysis", sub: "reading" });
	});

	it("stays where it is once flagged, whatever advance it is sent", () => {
		const state = buildStateInAnalysis();

		state.record("flagged", {});
		expect(state.stage).toEqual({ name: "analysis", status: "summarizing", rest: "flagged" });
		expect(state.determinePhase()).toEqual({ name: "analysis", sub: "summarizing" });

		state.record("analysis-summarized", {});
		expect(state.stage).toEqual({ name: "analysis", status: "flagged" });
		expect(state.determinePhase()).toEqual({ name: "analysis", sub: "flagged" });

		expect(state.apply("advance", FROM_ANALYZED)).toBe(false);
		expect(state.apply("advance", { from: { name: "analysis", sub: "flagged" } })).toBe(false);
		expect(state.stage).toEqual({ name: "analysis", status: "flagged" });

		state.record("analyzed", {});
		state.record("analysis-summarized", {});
		expect(state.stage).toEqual({ name: "analysis", status: "flagged" });
	});

	it("waits for the job once analyzed, and moves to inviting only when it advances them", () => {
		const state = buildStateInAnalysis();

		expect(state.apply("advance", FROM_ANALYZED)).toBe(false);
		expect(state.stage).toEqual({ name: "analysis", status: "reading" });

		state.record("analyzed", {});
		expect(state.stage).toEqual({ name: "analysis", status: "summarizing", rest: "analyzed" });
		expect(state.apply("advance", FROM_ANALYZED)).toBe(false);

		state.record("analysis-summarized", {});
		expect(state.stage).toEqual({ name: "analysis", status: "analyzed" });

		expect(state.apply("advance", FROM_SCREENED)).toBe(false);
		expect(state.stage).toEqual({ name: "analysis", status: "analyzed" });

		expect(state.apply("advance", FROM_ANALYZED)).toBe(true);
		expect(state.stage).toEqual({
			name: "screening",
			interview: { status: "inviting" },
		});

		expect(state.apply("advance", FROM_ANALYZED)).toBe(false);
	});

	it("moves on from analysis only once", () => {
		const state = buildInvitedState();
		const before = state.toObject();

		state.record("analyzed", {});
		state.record("analysis-summarized", {});

		expect(state.toObject()).toEqual(before);
	});

	it("rests only once its summaries are written", () => {
		const state = buildStateInAnalysis();

		state.record("analysis-summarized", {});

		expect(state.stage).toEqual({ name: "analysis", status: "reading" });
	});

	it.each(["applied", "resume"] as const)("accepts %s, which changes nothing", (signal) => {
		const state = buildInvitedState();
		const before = state.toObject();

		expect(state.apply(signal, {})).toBe(true);
		expect(state.toObject()).toEqual(before);
	});

	it("has no interview or assessment before their stages, and waits on nothing", () => {
		const state = buildStateInAnalysis();
		const before = state.toObject();

		state.record("interview-uninvited", {});
		state.record("interview-closed", {});
		state.record("deadline-passed", {});

		expect(state.interview).toBeNull();
		expect(state.assessment).toBeNull();
		expect(state.deadline).toBeNull();
		expect(state.toObject()).toEqual(before);
	});
});

describe("ApplicationState's interview", () => {
	it("is invited, waiting for its first look", () => {
		const state = buildInvitedState();

		expect(state.interview).toEqual({
			status: "invited",
			id: interviewId,
			reminderCount: 0,
			followUpCount: 0,
			lookAt: LOOK_AT,
			due: false,
			again: false,
			unknownSince: null,
		});
		expect(state.deadline).toBe(LOOK_AT);
		expect(state.determinePhase()).toEqual({ name: "screening", sub: "invited" });
	});

	it("probes once told to look at this interview, and comes back to wait", () => {
		const state = buildInvitedState();

		expect(state.apply("interview-changed", { interviewId })).toBe(true);
		expect(state.determinePhase()).toEqual({ name: "screening", sub: "probing" });

		state.record("interview-look-began", {});
		state.record("interview-looked", { ...LOOKED, lookAt: LOOK_AT + 1 });
		expect(state.determinePhase()).toEqual({ name: "screening", sub: "invited" });
		expect(state.deadline).toBe(LOOK_AT + 1);
	});

	it("probes once its look comes due", () => {
		const state = buildInvitedState();

		state.record("deadline-passed", {});

		expect(state.determinePhase()).toEqual({ name: "screening", sub: "probing" });
	});

	it("looks once more when told to during a look, which may have missed it", () => {
		const state = buildInvitedState();
		state.apply("interview-changed", { interviewId });
		state.record("interview-look-began", {});

		state.apply("interview-changed", { interviewId });
		state.record("interview-looked", LOOKED);
		expect(state.determinePhase()).toEqual({ name: "screening", sub: "probing" });

		state.record("interview-look-began", {});
		state.record("interview-looked", LOOKED);
		expect(state.determinePhase()).toEqual({ name: "screening", sub: "invited" });
	});

	it("becomes started once a look finds its first question began, keeping what the look says", () => {
		const state = buildInvitedState();
		state.record("deadline-passed", {});

		state.record("interview-looked", {
			started: true,
			reminderCount: 2,
			followUpCount: 1,
			lookAt: LOOK_AT + 1,
			unknownSince: 7,
		});

		expect(state.interview).toEqual({
			status: "started",
			id: interviewId,
			reminderCount: 2,
			followUpCount: 1,
			lookAt: LOOK_AT + 1,
			due: false,
			again: false,
			unknownSince: 7,
		});
		expect(state.determinePhase()).toEqual({ name: "screening", sub: "started" });
	});

	it("evaluates when a look finds it ended", () => {
		const state = buildInvitedState();

		state.record("interview-ended", { reason: "covered", endedAt: ENDED_AT });

		expect(state.interview).toEqual({
			status: "evaluating",
			id: interviewId,
			since: ENDED_AT,
			reason: "covered",
		});
		expect(state.deadline).toBeNull();
		expect(state.determinePhase()).toEqual({ name: "screening", sub: "evaluating" });
	});

	it.each(["evaluated", "abandoned", "completed"] as const)(
		"summarizes, renders, then rests at %s once the evaluation says so, keeping why it ended and no charge",
		(rest) => {
			const state = buildInvitedState();
			state.record("interview-ended", { reason: "out-of-time", endedAt: ENDED_AT });

			state.record("interview-evaluated", { rest });
			expect(state.interview).toEqual({
				status: "summarizing",
				id: interviewId,
				reason: "out-of-time",
				rest,
			});
			expect(state.determinePhase()).toEqual({ name: "screening", sub: "summarizing" });

			state.record("interview-summarized", {});
			expect(state.interview).toEqual({
				status: "rendering",
				id: interviewId,
				reason: "out-of-time",
				rest,
			});
			expect(state.determinePhase()).toEqual({ name: "screening", sub: "rendering" });
			expect(state.apply("advance", { from: { name: "screening", sub: rest } })).toBe(false);

			state.record("interview-rendered", {});
			expect(state.interview).toEqual({ status: rest, id: interviewId, reason: "out-of-time" });
			expect(state.deadline).toBeNull();
			expect(state.determinePhase()).toEqual({ name: "screening", sub: rest });
			expect(state.apply("interview-changed", { interviewId })).toBe(false);
		},
	);

	it("takes an evaluation only while evaluating, and only for the screening interview", () => {
		const invited = buildInvitedState();
		const before = invited.toObject();
		invited.record("interview-evaluated", { rest: "evaluated" });
		expect(invited.toObject()).toEqual(before);

		const analysis = buildStateInAnalysis();
		analysis.record("interview-evaluated", { rest: "evaluated" });
		expect(analysis.interview).toBeNull();

		const rested = buildInvitedState();
		rested.record("interview-ended", { reason: "covered", endedAt: ENDED_AT });
		rested.record("interview-evaluated", { rest: "abandoned" });
		rested.record("interview-evaluated", { rest: "evaluated" });
		expect(rested.interview).toMatchObject({ status: "summarizing", rest: "abandoned" });
	});

	it("is summarized only while summarizing", () => {
		const state = buildInvitedState();
		state.record("interview-ended", { reason: "covered", endedAt: ENDED_AT });
		const before = state.toObject();

		state.record("interview-summarized", {});
		expect(state.toObject()).toEqual(before);

		const analysis = buildStateInAnalysis();
		analysis.record("interview-summarized", {});
		expect(analysis.interview).toBeNull();
	});

	it("is rendered only while rendering", () => {
		const state = buildInvitedState();
		state.record("interview-ended", { reason: "covered", endedAt: ENDED_AT });
		state.record("interview-evaluated", { rest: "evaluated" });
		const before = state.toObject();

		state.record("interview-rendered", {});
		expect(state.toObject()).toEqual(before);

		const analysis = buildStateInAnalysis();
		analysis.record("interview-rendered", {});
		expect(analysis.interview).toBeNull();
	});

	it("is not closed while evaluating: only the evaluation ends that", () => {
		const state = buildInvitedState();
		state.record("interview-ended", { reason: "covered", endedAt: ENDED_AT });

		state.record("interview-closed", {});

		expect(state.interview?.status).toBe("evaluating");
	});

	it("cancels when a look finds they never reached a question, and closes dormant", () => {
		const state = buildInvitedState();

		state.record("interview-lapsed", {});
		expect(state.interview).toEqual({ status: "cancelling", id: interviewId });

		state.record("interview-closed", {});
		expect(state.interview).toEqual({ status: "dormant", id: interviewId });
		expect(state.apply("interview-changed", { interviewId })).toBe(false);
	});

	it("rejects being told to look at an interview it does not follow", () => {
		const state = buildInvitedState();
		const before = state.toObject();

		expect(state.apply("interview-changed", { interviewId: OTHER_INTERVIEW })).toBe(false);
		expect(state.toObject()).toEqual(before);

		const uninvited = buildStateInAnalysis();
		expect(uninvited.apply("interview-changed", { interviewId })).toBe(false);
	});

	it("looks only at an interview not over, and closes only one cancelling", () => {
		const state = buildInvitedState();
		state.record("interview-ended", { reason: "out-of-time", endedAt: ENDED_AT });

		state.record("deadline-passed", {});
		state.record("interview-look-began", {});
		state.record("interview-looked", LOOKED);
		state.record("interview-lapsed", {});
		expect(state.interview?.status).toBe("evaluating");

		const notInvited = buildStateInAnalysis();
		notInvited.record("analyzed", {});
		notInvited.record("analysis-summarized", {});
		notInvited.apply("advance", FROM_ANALYZED);
		notInvited.record("interview-uninvited", {});
		notInvited.record("interview-closed", {});
		notInvited.record("deadline-passed", {});
		expect(notInvited.interview).toEqual({ status: "uninvited" });
		expect(notInvited.deadline).toBeNull();
	});
});

/** When the assessment was assigned, and when the candidate opened it, in ms. */
const ASSIGNED_AT = 1_000;
const OPENED_AT = 5_000;

/** A state whose interview is over, its assessment assigned at ASSIGNED_AT. */
function buildAssessingState(): ApplicationState {
	const state = buildInvitedState();
	state.record("interview-ended", { reason: "covered", endedAt: ENDED_AT });
	state.record("interview-evaluated", { rest: "evaluated" });
	state.record("interview-summarized", {});
	state.record("interview-rendered", {});
	state.apply("advance", FROM_SCREENED);
	state.record("assessment-invited", { assignedAt: ASSIGNED_AT });
	return state;
}

describe("ApplicationState's assessment", () => {
	it("is assigned once, and only once the interview is over", () => {
		const open = buildInvitedState();
		const fromInvited = { from: { name: "screening", sub: "invited" } } as const;
		expect(open.apply("advance", FROM_SCREENED)).toBe(false);
		expect(open.apply("advance", fromInvited)).toBe(false);
		expect(buildStateInAnalysis().apply("advance", FROM_SCREENED)).toBe(false);

		const over = buildStateInAnalysis();
		const fromUninvited = { from: { name: "screening", sub: "uninvited" } } as const;
		over.record("analyzed", {});
		over.record("analysis-summarized", {});
		over.apply("advance", FROM_ANALYZED);
		over.record("interview-uninvited", {});
		expect(over.apply("advance", FROM_SCREENED)).toBe(false);
		expect(over.apply("advance", fromUninvited)).toBe(true);
		expect(over.stage).toEqual({ name: "assessment", assessment: { status: "inviting" } });
		expect(over.apply("advance", fromUninvited)).toBe(false);
	});

	it.each(["evaluated", "abandoned", "completed"] as const)(
		"moves on from an interview resting at %s, named by the advance",
		(rest) => {
			const state = buildInvitedState();
			state.record("interview-ended", { reason: "covered", endedAt: ENDED_AT });
			state.record("interview-evaluated", { rest });
			state.record("interview-summarized", {});
			state.record("interview-rendered", {});

			expect(state.apply("advance", { from: { name: "screening", sub: rest } })).toBe(true);

			expect(state.stage).toEqual({ name: "assessment", assessment: { status: "inviting" } });
		},
	);

	it("moves on from an interview gone dormant", () => {
		const state = buildInvitedState();
		state.record("interview-lapsed", {});
		state.record("interview-closed", {});

		expect(state.apply("advance", { from: { name: "screening", sub: "dormant" } })).toBe(true);

		expect(state.stage).toEqual({ name: "assessment", assessment: { status: "inviting" } });
	});

	it("does not move on from an interview still evaluating, or by naming another rest", () => {
		const state = buildInvitedState();
		const fromEvaluating = { from: { name: "screening", sub: "evaluating" } };
		const parsed = APPLICATION_SIGNALS.advance.safeParse(fromEvaluating);
		state.record("interview-ended", { reason: "covered", endedAt: ENDED_AT });

		expect(parsed.success).toBe(false);
		expect(state.apply("advance", FROM_SCREENED)).toBe(false);
		expect(state.interview?.status).toBe("evaluating");

		state.record("interview-evaluated", { rest: "abandoned" });
		state.record("interview-summarized", {});
		state.record("interview-rendered", {});
		expect(state.apply("advance", FROM_SCREENED)).toBe(false);
		expect(state.interview?.status).toBe("abandoned");
	});

	it("is invited only once, from inviting", () => {
		const state = buildAssessingState();
		const before = state.toObject();

		state.record("assessment-invited", { assignedAt: ASSIGNED_AT + 1 });

		expect(state.toObject()).toEqual(before);
	});

	it("reminds to start every interval from the invitation, then goes dormant, with no deadline after", () => {
		const state = buildAssessingState();

		for (let sent = 0; sent < MAX_REMINDERS; sent++) {
			expect(state.deadline).toBe(ASSIGNED_AT + (sent + 1) * REMINDER_INTERVAL_MS);
			state.record("deadline-passed", {});
			expect(state.deadline).toBeNull();
			state.record("assessment-reminded", { type: "start" });
		}
		state.record("deadline-passed", {});
		state.record("assessment-lapsed", { type: "start" });

		expect(state.assessment).toMatchObject({
			type: "start",
			reminderCount: MAX_REMINDERS,
			dormant: true,
		});
		expect(state.deadline).toBeNull();

		const before = state.toObject();
		state.record("deadline-passed", {});
		expect(state.toObject()).toEqual(before);
	});

	it("counts the reminders to submit from the opening, once", () => {
		const state = buildAssessingState();
		state.record("deadline-passed", {});
		state.record("assessment-reminded", { type: "start" });

		expect(state.apply("assessment-opened", { openedAt: OPENED_AT })).toBe(true);
		expect(state.assessment).toMatchObject({ type: "submit", since: OPENED_AT, reminderCount: 0 });
		expect(state.deadline).toBe(OPENED_AT + REMINDER_INTERVAL_MS);
		expect(state.apply("assessment-opened", { openedAt: OPENED_AT + 1 })).toBe(false);
	});

	it("ignores a reminder of a type the candidate moved past while it was sent", () => {
		const state = buildAssessingState();
		state.record("deadline-passed", {});
		state.apply("assessment-opened", { openedAt: OPENED_AT });

		state.record("assessment-reminded", { type: "start" });
		state.record("assessment-lapsed", { type: "start" });

		expect(state.assessment).toMatchObject({ type: "submit", reminderCount: 0, dormant: false });
	});

	it("keeps a dormant candidate dormant when they open it: no reminder restarts", () => {
		const state = buildAssessingState();
		for (let sent = 0; sent < MAX_REMINDERS; sent++) {
			state.record("deadline-passed", {});
			state.record("assessment-reminded", { type: "start" });
		}
		state.record("deadline-passed", {});
		state.record("assessment-lapsed", { type: "start" });

		expect(state.apply("assessment-opened", { openedAt: OPENED_AT })).toBe(true);
		expect(state.deadline).toBeNull();
		expect(state.apply("assessment-submitted", {})).toBe(true);
	});

	it("archives once submitted, once, waits for the job, then holds the charge and evaluates it", () => {
		const state = buildAssessingState();
		state.apply("assessment-opened", { openedAt: OPENED_AT });
		expect(state.apply("advance", FROM_SUBMITTED)).toBe(false);

		expect(state.apply("assessment-submitted", {})).toBe(true);
		expect(state.assessment).toEqual({ status: "pulling" });
		expect(state.deadline).toBeNull();
		expect(state.apply("assessment-submitted", {})).toBe(false);

		state.record("assessment-pulled", {});
		expect(state.assessment).toEqual({ status: "submitted" });
		expect(state.determinePhase()).toEqual({ name: "assessment", sub: "submitted" });

		expect(state.apply("advance", FROM_EVALUATED)).toBe(false);
		expect(state.apply("advance", FROM_SUBMITTED)).toBe(true);
		expect(state.assessment).toEqual({ status: "holding" });
		expect(state.apply("advance", FROM_SUBMITTED)).toBe(false);

		state.record("assessment-charged", { chargeId });
		expect(state.assessment).toEqual({ status: "evaluating", chargeId });

		state.record("assessment-evaluated", {});
		expect(state.assessment).toEqual({ status: "summarizing" });
		expect(state.determinePhase()).toEqual({ name: "assessment", sub: "summarizing" });
		expect(state.apply("advance", FROM_EVALUATED)).toBe(false);

		state.record("assessment-summarized", {});
		expect(state.assessment).toEqual({ status: "evaluated" });
	});

	it("sends a released submission back to wait when the stage has filled", () => {
		const state = buildAssessingState();
		state.apply("assessment-opened", { openedAt: OPENED_AT });
		state.apply("assessment-submitted", {});
		state.record("assessment-pulled", {});

		state.apply("advance", FROM_SUBMITTED);
		expect(state.assessment).toEqual({ status: "holding" });

		state.record("assessment-refused", {});

		expect(state.assessment).toEqual({ status: "submitted" });
	});

	it("takes each of those steps only from the one before", () => {
		const state = buildAssessingState();
		const before = state.toObject();

		state.record("assessment-charged", { chargeId });
		state.record("assessment-refused", {});
		state.record("assessment-pulled", {});
		state.record("assessment-evaluated", {});
		state.record("assessment-summarized", {});

		expect(state.toObject()).toEqual(before);
	});
});

/** The technical interview's id, its charge's, and when it is first looked at, in ms. */
const TECHNICAL_ID = InterviewIdSchema.parse("5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1a");
const TECHNICAL_LOOK_AT = 1_209_600_000;

/** A state whose assessment is evaluated, the screening interview over. */
function buildEvaluatedState(): ApplicationState {
	const state = buildAssessingState();
	state.apply("assessment-submitted", {});
	state.record("assessment-pulled", {});
	state.apply("advance", FROM_SUBMITTED);
	state.record("assessment-charged", { chargeId });
	state.record("assessment-evaluated", {});
	state.record("assessment-summarized", {});
	return state;
}

/** A state invited to the technical interview. */
function buildStateInvitedToTechnical(): ApplicationState {
	const state = buildEvaluatedState();
	state.apply("advance", FROM_EVALUATED);
	state.record("interview-invited", {
		id: TECHNICAL_ID,
		lookAt: TECHNICAL_LOOK_AT,
	});
	return state;
}

describe("ApplicationState's technical interview", () => {
	it("is assigned once, and only once the assessment is evaluated", () => {
		expect(buildAssessingState().apply("advance", FROM_EVALUATED)).toBe(false);

		const state = buildEvaluatedState();
		expect(state.apply("advance", FROM_EVALUATED)).toBe(true);
		expect(state.stage).toEqual({
			name: "technical",
			interview: { status: "inviting" },
		});
		expect(state.apply("advance", FROM_EVALUATED)).toBe(false);
	});

	it("is not invited when no plan could be written, and then waits on nothing", () => {
		const state = buildEvaluatedState();
		state.apply("advance", FROM_EVALUATED);

		state.record("interview-uninvited", {});

		expect(state.stage).toEqual({
			name: "technical",
			interview: { status: "uninvited" },
		});
		expect(state.deadline).toBeNull();
	});

	it("is invited, waiting for its first look", () => {
		const state = buildStateInvitedToTechnical();

		expect(state.interview).toMatchObject({
			status: "invited",
			id: TECHNICAL_ID,
			lookAt: TECHNICAL_LOOK_AT,
		});
		expect(state.deadline).toBe(TECHNICAL_LOOK_AT);
	});

	it("rests where its evaluation says, and only once it is evaluating", () => {
		const state = buildStateInvitedToTechnical();
		const before = state.toObject();
		state.record("interview-evaluated", { rest: "evaluated" });
		expect(state.toObject()).toEqual(before);

		state.record("interview-ended", { reason: "candidate-left", endedAt: ENDED_AT });
		state.record("interview-evaluated", { rest: "abandoned" });
		state.record("interview-summarized", {});
		state.record("interview-rendered", {});

		expect(state.stage).toEqual({
			name: "technical",
			interview: { status: "abandoned", id: TECHNICAL_ID, reason: "candidate-left" },
		});
		expect(state.determinePhase()).toEqual({ name: "technical", sub: "abandoned" });
	});

	it("probes when told to, then evaluates, and is not closed while evaluating", () => {
		const state = buildStateInvitedToTechnical();

		expect(state.apply("interview-changed", { interviewId: TECHNICAL_ID })).toBe(true);
		expect(state.determinePhase()).toEqual({ name: "technical", sub: "probing" });

		state.record("interview-ended", { reason: "covered", endedAt: ENDED_AT });
		expect(state.interview).toEqual({
			status: "evaluating",
			id: TECHNICAL_ID,
			since: ENDED_AT,
			reason: "covered",
		});
		expect(state.determinePhase()).toEqual({ name: "technical", sub: "evaluating" });

		state.record("interview-closed", {});
		expect(state.interview?.status).toBe("evaluating");

		state.record("interview-evaluated", { rest: "evaluated" });
		expect(state.interview).toEqual({
			status: "summarizing",
			id: TECHNICAL_ID,
			reason: "covered",
			rest: "evaluated",
		});
		expect(state.determinePhase()).toEqual({ name: "technical", sub: "summarizing" });

		state.record("interview-summarized", {});
		expect(state.interview).toEqual({
			status: "rendering",
			id: TECHNICAL_ID,
			reason: "covered",
			rest: "evaluated",
		});
		expect(state.determinePhase()).toEqual({ name: "technical", sub: "rendering" });

		state.record("interview-rendered", {});
		expect(state.stage).toEqual({
			name: "technical",
			interview: { status: "evaluated", id: TECHNICAL_ID, reason: "covered" },
		});
	});

	it("rejects being told to look at another interview, or the screening one again", () => {
		const state = buildStateInvitedToTechnical();
		const before = state.toObject();

		expect(state.apply("interview-changed", { interviewId: OTHER_INTERVIEW })).toBe(false);
		expect(state.apply("interview-changed", { interviewId })).toBe(false);
		expect(state.toObject()).toEqual(before);
	});

	it("cancels when a look finds they never reached a question, and closes dormant", () => {
		const state = buildStateInvitedToTechnical();

		state.record("interview-lapsed", {});
		expect(state.interview).toEqual({ status: "cancelling", id: TECHNICAL_ID });

		state.record("interview-closed", {});
		expect(state.interview).toEqual({ status: "dormant", id: TECHNICAL_ID });
	});
});
