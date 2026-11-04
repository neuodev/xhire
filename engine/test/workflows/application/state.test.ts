import {
	ApplicationIdSchema,
	asTransactionId,
	InterviewIdSchema,
	JobIdSchema,
} from "@xhire/common";
import type { SignalPayload } from "@xhire/workflows";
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

/** An interview no run here was invited to. */
const OTHER_INTERVIEW = InterviewIdSchema.parse("3e2d1c0b-8a9f-4e7d-9c6b-5a4f3e2d1c0b");

/** A week from the epoch, in ms. */
const EXPIRES_AT = 604_800_000;

/** The advances the job sends, each naming the phase it saw the candidate at. */
const FROM_ANALYZED = { from: { name: "analysis", sub: "analyzed" } } as const;
const FROM_COMPLETED = { from: { name: "screening", sub: "completed" } } as const;
const FROM_EVALUATED = { from: { name: "assessment", sub: "evaluated" } } as const;

/** A state at the first stage: the candidate is being read. */
function buildStateInAnalysis(): ApplicationState {
	return ApplicationState.from({
		applicationId,
		jobId,
		stage: { name: "analysis", status: "reading" },
		reported: null,
	});
}

/** A state analyzed and invited to the interview. */
function buildInvitedState(): ApplicationState {
	const state = buildStateInAnalysis();
	state.record("analyzed", {});
	state.apply("advance", FROM_ANALYZED);
	state.record("interview-invited", { id: interviewId, chargeId, expiresAt: EXPIRES_AT });
	return state;
}

describe("ApplicationRunStateSchema", () => {
	it("reads what a run hands on, at every stage", () => {
		const state = buildInvitedState();

		expect(ApplicationRunStateSchema.parse(state.toObject())).toEqual(state.toObject());
		expect(ApplicationRunStateSchema.parse(buildStateInAnalysis().toObject())).toEqual({
			applicationId,
			jobId,
			stage: { name: "analysis", status: "reading" },
			reported: null,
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
				reported: null,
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
				reminders: 0,
				due: false,
				dormant: false,
			},
		};
		const handed = { applicationId, jobId, stage, reported: null };

		expect(ApplicationRunStateSchema.safeParse(handed).success).toBe(false);
	});

	it("refuses a stage that lacks what it needs", () => {
		const stage = { name: "screening" };
		const handed = { applicationId, jobId, stage, reported: null };

		expect(ApplicationRunStateSchema.safeParse(handed).success).toBe(false);
	});
});

describe("ApplicationState", () => {
	it("hands the next run everything it knows", () => {
		const state = buildInvitedState();

		expect(ApplicationState.from(state.toObject()).toObject()).toEqual(state.toObject());
	});

	it("stays where it is once flagged, whatever advance it is sent", () => {
		const state = buildStateInAnalysis();

		state.record("flagged", {});
		expect(state.stage).toEqual({ name: "analysis", status: "flagged" });
		expect(state.determinePhase()).toEqual({ name: "analysis", sub: "flagged" });

		expect(state.apply("advance", FROM_ANALYZED)).toBe(false);
		expect(state.apply("advance", { from: { name: "analysis", sub: "flagged" } })).toBe(false);
		expect(state.stage).toEqual({ name: "analysis", status: "flagged" });

		state.record("analyzed", {});
		expect(state.stage).toEqual({ name: "analysis", status: "flagged" });
	});

	it("waits for the job once analyzed, and moves to inviting only when it advances them", () => {
		const state = buildStateInAnalysis();

		expect(state.apply("advance", FROM_ANALYZED)).toBe(false);
		expect(state.stage).toEqual({ name: "analysis", status: "reading" });

		state.record("analyzed", {});
		expect(state.stage).toEqual({ name: "analysis", status: "analyzed" });

		expect(state.apply("advance", FROM_COMPLETED)).toBe(false);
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

		expect(state.toObject()).toEqual(before);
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
	it("is invited until the invitation runs out", () => {
		const state = buildInvitedState();

		expect(state.interview).toEqual({
			status: "invited",
			id: interviewId,
			chargeId,
			expiresAt: EXPIRES_AT,
		});
		expect(state.deadline).toBe(EXPIRES_AT);
	});

	it("ends when the agent ends it, once, and closes completed", () => {
		const state = buildInvitedState();
		const ended: SignalPayload<"interview-ended"> = { interviewId, reason: "covered" };

		expect(state.apply("interview-ended", ended)).toBe(true);
		expect(state.interview).toEqual({
			status: "settling",
			id: interviewId,
			chargeId,
			reason: "covered",
		});
		expect(state.deadline).toBeNull();
		expect(state.apply("interview-ended", ended)).toBe(false);

		state.record("interview-closed", {});
		expect(state.interview).toEqual({ status: "completed", id: interviewId, reason: "covered" });
		expect(state.apply("interview-ended", ended)).toBe(false);
	});

	it("rejects the end of an interview it did not invite to", () => {
		const state = buildInvitedState();
		const before = state.toObject();

		expect(
			state.apply("interview-ended", { interviewId: OTHER_INTERVIEW, reason: "covered" }),
		).toBe(false);
		expect(state.toObject()).toEqual(before);

		const uninvited = buildStateInAnalysis();
		expect(uninvited.apply("interview-ended", { interviewId, reason: "covered" })).toBe(false);
	});

	it("expires when the invitation runs out, and rejects an end that comes after", () => {
		const state = buildInvitedState();

		state.record("deadline-passed", {});
		expect(state.interview).toEqual({ status: "cancelling", id: interviewId, chargeId });
		expect(state.apply("interview-ended", { interviewId, reason: "covered" })).toBe(false);

		state.record("interview-closed", {});
		expect(state.interview).toEqual({ status: "expired", id: interviewId });
	});

	it("settles instead when D1 says the agent ended it, only once it is cancelling", () => {
		const state = buildInvitedState();
		const before = state.toObject();

		state.record("interview-unheard", { reason: "covered" });
		expect(state.toObject()).toEqual(before);

		state.record("deadline-passed", {});
		state.record("interview-unheard", { reason: "covered" });
		expect(state.interview).toEqual({
			status: "settling",
			id: interviewId,
			chargeId,
			reason: "covered",
		});
	});

	it("expires only an invited interview, and closes only one settling or cancelling", () => {
		const state = buildInvitedState();
		state.apply("interview-ended", { interviewId, reason: "out-of-time" });

		state.record("deadline-passed", {});
		expect(state.interview?.status).toBe("settling");

		const notInvited = buildStateInAnalysis();
		notInvited.record("analyzed", {});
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
	state.apply("interview-ended", { interviewId, reason: "covered" });
	state.record("interview-closed", {});
	state.apply("advance", FROM_COMPLETED);
	state.record("assessment-invited", { assignedAt: ASSIGNED_AT });
	return state;
}

describe("ApplicationState's assessment", () => {
	it("is assigned once, and only once the interview is over", () => {
		const open = buildInvitedState();
		const fromInvited = { from: { name: "screening", sub: "invited" } } as const;
		expect(open.apply("advance", FROM_COMPLETED)).toBe(false);
		expect(open.apply("advance", fromInvited)).toBe(false);
		expect(buildStateInAnalysis().apply("advance", FROM_COMPLETED)).toBe(false);

		const over = buildStateInAnalysis();
		const fromUninvited = { from: { name: "screening", sub: "uninvited" } } as const;
		over.record("analyzed", {});
		over.apply("advance", FROM_ANALYZED);
		over.record("interview-uninvited", {});
		expect(over.apply("advance", FROM_COMPLETED)).toBe(false);
		expect(over.apply("advance", fromUninvited)).toBe(true);
		expect(over.stage).toEqual({ name: "assessment", assessment: { status: "inviting" } });
		expect(over.apply("advance", fromUninvited)).toBe(false);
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
			reminders: MAX_REMINDERS,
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
		expect(state.assessment).toMatchObject({ type: "submit", since: OPENED_AT, reminders: 0 });
		expect(state.deadline).toBe(OPENED_AT + REMINDER_INTERVAL_MS);
		expect(state.apply("assessment-opened", { openedAt: OPENED_AT + 1 })).toBe(false);
	});

	it("ignores a reminder of a type the candidate moved past while it was sent", () => {
		const state = buildAssessingState();
		state.record("deadline-passed", {});
		state.apply("assessment-opened", { openedAt: OPENED_AT });

		state.record("assessment-reminded", { type: "start" });
		state.record("assessment-lapsed", { type: "start" });

		expect(state.assessment).toMatchObject({ type: "submit", reminders: 0, dormant: false });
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

	it("holds the charge once submitted, once, then archives the repository and evaluates it", () => {
		const state = buildAssessingState();
		state.apply("assessment-opened", { openedAt: OPENED_AT });

		expect(state.apply("assessment-submitted", {})).toBe(true);
		expect(state.assessment).toEqual({ status: "holding" });
		expect(state.deadline).toBeNull();
		expect(state.apply("assessment-submitted", {})).toBe(false);

		state.record("assessment-charged", { chargeId });
		expect(state.assessment).toEqual({ status: "archiving", chargeId });

		state.record("assessment-archived", {});
		expect(state.assessment).toEqual({ status: "evaluating", chargeId });

		state.record("assessment-evaluated", {});
		expect(state.assessment).toEqual({ status: "evaluated" });
	});

	it("takes each of those steps only from the one before", () => {
		const state = buildAssessingState();
		const before = state.toObject();

		state.record("assessment-charged", { chargeId });
		state.record("assessment-archived", {});
		state.record("assessment-evaluated", {});

		expect(state.toObject()).toEqual(before);
	});
});

/** The technical interview's id, its charge's, and when its invitation runs out, in ms. */
const TECHNICAL_ID = InterviewIdSchema.parse("5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1a");
const TECHNICAL_CHARGE = asTransactionId("9a8b7c6d-5e4f-4a3b-8c1d-0e9f8a7b6c5d");
const TECHNICAL_EXPIRES_AT = 1_209_600_000;

/** A state whose assessment is evaluated, the screening interview over. */
function buildEvaluatedState(): ApplicationState {
	const state = buildAssessingState();
	state.apply("assessment-submitted", {});
	state.record("assessment-charged", { chargeId });
	state.record("assessment-archived", {});
	state.record("assessment-evaluated", {});
	return state;
}

/** A state invited to the technical interview. */
function buildStateInvitedToTechnical(): ApplicationState {
	const state = buildEvaluatedState();
	state.apply("advance", FROM_EVALUATED);
	state.record("interview-invited", {
		id: TECHNICAL_ID,
		chargeId: TECHNICAL_CHARGE,
		expiresAt: TECHNICAL_EXPIRES_AT,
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

	it("is invited until the invitation runs out", () => {
		const state = buildStateInvitedToTechnical();

		expect(state.interview).toEqual({
			status: "invited",
			id: TECHNICAL_ID,
			chargeId: TECHNICAL_CHARGE,
			expiresAt: TECHNICAL_EXPIRES_AT,
		});
		expect(state.deadline).toBe(TECHNICAL_EXPIRES_AT);
	});

	it("ends when the agent ends it by its id, once, and closes completed", () => {
		const state = buildStateInvitedToTechnical();
		const ended: SignalPayload<"interview-ended"> = {
			interviewId: TECHNICAL_ID,
			reason: "covered",
		};

		expect(state.apply("interview-ended", ended)).toBe(true);
		expect(state.interview).toEqual({
			status: "settling",
			id: TECHNICAL_ID,
			chargeId: TECHNICAL_CHARGE,
			reason: "covered",
		});
		expect(state.apply("interview-ended", ended)).toBe(false);

		state.record("interview-closed", {});
		expect(state.stage).toEqual({
			name: "technical",
			interview: { status: "completed", id: TECHNICAL_ID, reason: "covered" },
		});
	});

	it("rejects the end of an interview that is not this one", () => {
		const state = buildStateInvitedToTechnical();
		const before = state.toObject();

		const ended = state.apply("interview-ended", {
			interviewId: OTHER_INTERVIEW,
			reason: "covered",
		});

		expect(ended).toBe(false);
		expect(state.toObject()).toEqual(before);
	});

	it("rejects the screening interview's old id when it comes again", () => {
		const state = buildStateInvitedToTechnical();
		const before = state.toObject();

		expect(state.apply("interview-ended", { interviewId, reason: "covered" })).toBe(false);
		expect(state.toObject()).toEqual(before);
	});

	it("expires when the invitation runs out, and rejects an end that comes after", () => {
		const state = buildStateInvitedToTechnical();

		state.record("deadline-passed", {});
		expect(state.interview).toEqual({
			status: "cancelling",
			id: TECHNICAL_ID,
			chargeId: TECHNICAL_CHARGE,
		});
		const late = state.apply("interview-ended", { interviewId: TECHNICAL_ID, reason: "covered" });
		expect(late).toBe(false);

		state.record("interview-closed", {});
		expect(state.interview).toEqual({ status: "expired", id: TECHNICAL_ID });
	});
});
