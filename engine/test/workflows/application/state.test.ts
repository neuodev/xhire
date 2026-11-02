import type { SignalPayload } from "@xhire/workflows";
import { describe, expect, it } from "vitest";

import { phaseOf } from "@/workflows/application/phase";
import {
	ApplicationState,
	MAX_REMINDERS,
	REMINDER_INTERVAL_MS,
} from "@/workflows/application/state";

const applicationId = "0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90";
const interviewId = "7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c";
const chargeId = "3e2d1c0b-8a9f-4e7d-9c6b-5a4f3e2d1c0b";

/** A week from the epoch, in ms. */
const EXPIRES_AT = 604_800_000;

/** A state screened and invited to the interview. */
function invited(): ApplicationState {
	const state = ApplicationState.new({ applicationId });
	state.apply("applied", {});
	state.markScreened();
	state.markInterviewInvited({ id: interviewId, chargeId, expiresAt: EXPIRES_AT });
	return state;
}

describe("ApplicationState", () => {
	it("starts a run with nothing happened", () => {
		expect(ApplicationState.new({ applicationId }).toObject()).toEqual({
			applicationId,
			applied: false,
			screened: false,
			interview: null,
			assessment: null,
			technical: null,
		});
	});

	it("applies applied at once", () => {
		const state = ApplicationState.new({ applicationId });

		expect(state.apply("applied", {})).toBe(true);
		expect(state.applied).toBe(true);
	});

	it("rejects a second applied, changing nothing, so the candidate is not screened again", () => {
		const state = ApplicationState.new({ applicationId });
		state.apply("applied", {});
		state.markScreened();
		const before = state.toObject();

		expect(state.apply("applied", {})).toBe(false);
		expect(state.toObject()).toEqual(before);
	});

	it("hands the next run everything it knows", () => {
		const state = invited();

		const next = ApplicationState.new({ applicationId, carried: state.toObject() });

		expect(next.toObject()).toEqual(state.toObject());
	});

	it("reads a run handed on by a build from before interviews as not yet invited", () => {
		const state = ApplicationState.new({
			applicationId,
			carried: { applicationId, applied: true, screened: true },
		});

		expect(state.interview).toBeNull();
	});
});

describe("ApplicationState's interview", () => {
	it("is invited until the invitation runs out", () => {
		const state = invited();

		expect(state.interview).toEqual({
			status: "invited",
			id: interviewId,
			chargeId,
			expiresAt: EXPIRES_AT,
		});
		expect(state.deadline).toBe(EXPIRES_AT);
	});

	it("ends when the agent ends it, once, and closes completed", () => {
		const state = invited();
		const ended: SignalPayload<"interview-ended"> = { interviewId, reason: "covered" };

		expect(state.apply("interview-ended", ended)).toBe(true);
		expect(state.interview).toEqual({
			status: "ending",
			id: interviewId,
			chargeId,
			reason: "covered",
		});
		expect(state.deadline).toBeNull();
		expect(state.apply("interview-ended", ended)).toBe(false);

		state.markInterviewClosed();
		expect(state.interview).toEqual({ status: "completed", id: interviewId, reason: "covered" });
		expect(state.apply("interview-ended", ended)).toBe(false);
	});

	it("rejects the end of an interview it did not invite to", () => {
		const state = invited();
		const before = state.toObject();

		expect(state.apply("interview-ended", { interviewId: chargeId, reason: "covered" })).toBe(
			false,
		);
		expect(state.toObject()).toEqual(before);

		const uninvited = ApplicationState.new({ applicationId });
		expect(uninvited.apply("interview-ended", { interviewId, reason: "covered" })).toBe(false);
	});

	it("expires when the invitation runs out, and rejects an end that comes after", () => {
		const state = invited();

		state.markDeadlinePassed();
		expect(state.interview).toEqual({ status: "expiring", id: interviewId, chargeId });
		expect(state.apply("interview-ended", { interviewId, reason: "covered" })).toBe(false);

		state.markInterviewClosed();
		expect(state.interview).toEqual({ status: "expired", id: interviewId });
	});

	it("expires only an invited interview, and closes only one ending or expiring", () => {
		const state = invited();
		state.apply("interview-ended", { interviewId, reason: "out-of-time" });

		state.markDeadlinePassed();
		expect(state.interview?.status).toBe("ending");

		const notInvited = ApplicationState.new({ applicationId });
		notInvited.markInterviewNotInvited();
		notInvited.markInterviewClosed();
		notInvited.markDeadlinePassed();
		expect(notInvited.interview).toEqual({ status: "not-invited" });
		expect(notInvited.deadline).toBeNull();
	});

	it("starts a fresh run at the screening interview on a reset: screened, not yet invited", () => {
		const state = ApplicationState.new({ applicationId });

		expect(state.apply("reset", { to: "screening-interview" })).toBe(true);
		expect(state.toObject()).toEqual({
			applicationId,
			applied: true,
			screened: true,
			interview: null,
			assessment: null,
			technical: null,
		});
		expect(state.apply("applied", {})).toBe(false);
	});

	it("starts a fresh run at candidate analysis on a reset: applied, not yet screened", () => {
		const state = ApplicationState.new({ applicationId });

		expect(state.apply("reset", { to: "candidate-analysis" })).toBe(true);
		expect(state.toObject()).toEqual({
			applicationId,
			applied: true,
			screened: false,
			interview: null,
			assessment: null,
			technical: null,
		});
		expect(state.apply("applied", {})).toBe(false);
	});

	it("starts a fresh run at the assessment on a reset: interview over, assigned, not yet invited", () => {
		const state = ApplicationState.new({ applicationId });

		expect(state.apply("reset", { to: "assessment" })).toBe(true);
		expect(state.toObject()).toEqual({
			applicationId,
			applied: true,
			screened: true,
			interview: { status: "not-invited" },
			assessment: { status: "inviting" },
			technical: null,
		});
		expect(phaseOf(state)).toBe("inviting-to-assessment");
		expect(state.apply("assessment-assigned", {})).toBe(false);
	});

	it("starts a fresh run invited to a reopened interview, its plan kept, waiting for the call", () => {
		const state = ApplicationState.new({ applicationId });
		const reopened = {
			interviewId: "7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c",
			chargeId: "3d2c1b0a-9f8e-4d7c-b6a5-4f3e2d1c0b9a",
			expiresAt: 1_700_000_000_000,
		};

		expect(state.apply("interview-reopened", reopened)).toBe(true);
		expect(state.toObject()).toEqual({
			applicationId,
			applied: true,
			screened: true,
			interview: {
				status: "invited",
				id: reopened.interviewId,
				chargeId: reopened.chargeId,
				expiresAt: reopened.expiresAt,
			},
			assessment: null,
			technical: null,
		});
		expect(phaseOf(state)).toBe("invited");
		expect(state.deadline).toBe(reopened.expiresAt);
		// Already started: neither another reopening nor a reset goes on beside it.
		expect(state.apply("interview-reopened", reopened)).toBe(false);
		expect(state.apply("reset", { to: "screening-interview" })).toBe(false);
	});

	it("rejects a reset on a run that has done anything, changing nothing", () => {
		const state = invited();
		const before = state.toObject();

		expect(state.apply("reset", { to: "screening-interview" })).toBe(false);
		expect(state.apply("reset", { to: "candidate-analysis" })).toBe(false);
		expect(state.apply("reset", { to: "assessment" })).toBe(false);
		expect(state.toObject()).toEqual(before);

		const reset = ApplicationState.new({ applicationId });
		reset.apply("reset", { to: "screening-interview" });
		expect(reset.apply("reset", { to: "screening-interview" })).toBe(false);
	});
});

/** When the assessment was assigned, and when the candidate opened it, in ms. */
const ASSIGNED_AT = 1_000;
const OPENED_AT = 5_000;

/** A state whose interview is over, its assessment assigned at ASSIGNED_AT. */
function assessing(): ApplicationState {
	const state = invited();
	state.apply("interview-ended", { interviewId, reason: "covered" });
	state.markInterviewClosed();
	state.apply("assessment-assigned", {});
	state.markAssessmentInvited(ASSIGNED_AT);
	return state;
}

describe("ApplicationState's assessment", () => {
	it("is assigned once, and only once the interview is over", () => {
		const open = invited();
		expect(open.apply("assessment-assigned", {})).toBe(false);

		const over = ApplicationState.new({ applicationId });
		over.markInterviewNotInvited();
		expect(over.apply("assessment-assigned", {})).toBe(true);
		expect(over.assessment).toEqual({ status: "inviting" });
		expect(over.apply("assessment-assigned", {})).toBe(false);
	});

	it("reminds to start every interval from the invitation, then goes dormant, with no deadline after", () => {
		const state = assessing();

		for (let sent = 0; sent < MAX_REMINDERS; sent++) {
			expect(state.deadline).toBe(ASSIGNED_AT + (sent + 1) * REMINDER_INTERVAL_MS);
			state.markDeadlinePassed();
			expect(state.deadline).toBeNull();
			state.markAssessmentReminded("start");
		}
		state.markDeadlinePassed();
		state.markAssessmentDormant("start");

		expect(state.assessment).toMatchObject({
			line: "start",
			reminders: MAX_REMINDERS,
			dormant: true,
		});
		expect(state.deadline).toBeNull();
	});

	it("counts the reminders to submit from the opening, once", () => {
		const state = assessing();
		state.markDeadlinePassed();
		state.markAssessmentReminded("start");

		expect(state.apply("assessment-opened", { openedAt: OPENED_AT })).toBe(true);
		expect(state.assessment).toMatchObject({ line: "submit", since: OPENED_AT, reminders: 0 });
		expect(state.deadline).toBe(OPENED_AT + REMINDER_INTERVAL_MS);
		expect(state.apply("assessment-opened", { openedAt: OPENED_AT + 1 })).toBe(false);
	});

	it("ignores a reminder sent on a line the candidate moved past while it was sent", () => {
		const state = assessing();
		state.markDeadlinePassed();
		state.apply("assessment-opened", { openedAt: OPENED_AT });

		state.markAssessmentReminded("start");
		state.markAssessmentDormant("start");

		expect(state.assessment).toMatchObject({ line: "submit", reminders: 0, dormant: false });
	});

	it("keeps a dormant candidate dormant when they open it: no reminder restarts", () => {
		const state = assessing();
		for (let sent = 0; sent < MAX_REMINDERS; sent++) {
			state.markDeadlinePassed();
			state.markAssessmentReminded("start");
		}
		state.markDeadlinePassed();
		state.markAssessmentDormant("start");

		expect(state.apply("assessment-opened", { openedAt: OPENED_AT })).toBe(true);
		expect(state.deadline).toBeNull();
		expect(state.apply("assessment-submitted", {})).toBe(true);
	});

	it("holds the charge once submitted, once, then archives the repository and evaluates it", () => {
		const state = assessing();
		state.apply("assessment-opened", { openedAt: OPENED_AT });

		expect(state.apply("assessment-submitted", {})).toBe(true);
		expect(state.assessment).toEqual({ status: "holding" });
		expect(state.deadline).toBeNull();
		expect(state.apply("assessment-submitted", {})).toBe(false);

		state.markAssessmentCharged(chargeId);
		expect(state.assessment).toEqual({ status: "archiving", chargeId });

		state.markAssessmentArchived();
		expect(state.assessment).toEqual({ status: "evaluating", chargeId });

		state.markAssessmentEvaluated();
		expect(state.assessment).toEqual({ status: "evaluated" });
	});
});

/** The technical interview's id, its charge's, and when its invitation runs out, in ms. */
const TECHNICAL_ID = "5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1a";
const TECHNICAL_CHARGE = "9a8b7c6d-5e4f-4a3b-8c1d-0e9f8a7b6c5d";
const TECHNICAL_EXPIRES_AT = 1_209_600_000;

/** A state whose assessment is evaluated, the screening interview over. */
function buildEvaluatedState(): ApplicationState {
	const state = assessing();
	state.apply("assessment-submitted", {});
	state.markAssessmentCharged(chargeId);
	state.markAssessmentArchived();
	state.markAssessmentEvaluated();
	return state;
}

/** A state invited to the technical interview. */
function buildStateInvitedToTechnical(): ApplicationState {
	const state = buildEvaluatedState();
	state.apply("technical-assigned", {});
	state.markTechnicalInvited({
		id: TECHNICAL_ID,
		chargeId: TECHNICAL_CHARGE,
		expiresAt: TECHNICAL_EXPIRES_AT,
	});
	return state;
}

describe("ApplicationState's technical interview", () => {
	it("is assigned once, and only once the assessment is evaluated", () => {
		expect(assessing().apply("technical-assigned", {})).toBe(false);

		const state = buildEvaluatedState();
		expect(state.apply("technical-assigned", {})).toBe(true);
		expect(state.technical).toEqual({ status: "inviting" });
		expect(state.apply("technical-assigned", {})).toBe(false);
	});

	it("is not invited when no plan could be written, and then waits on nothing", () => {
		const state = buildEvaluatedState();
		state.apply("technical-assigned", {});

		state.markTechnicalNotInvited();

		expect(state.technical).toEqual({ status: "not-invited" });
		expect(state.deadline).toBeNull();
	});

	it("is invited until the invitation runs out", () => {
		const state = buildStateInvitedToTechnical();

		expect(state.technical).toEqual({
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
		expect(state.technical).toEqual({
			status: "ending",
			id: TECHNICAL_ID,
			chargeId: TECHNICAL_CHARGE,
			reason: "covered",
		});
		expect(state.apply("interview-ended", ended)).toBe(false);

		state.markTechnicalClosed();
		expect(state.technical).toEqual({
			status: "completed",
			id: TECHNICAL_ID,
			reason: "covered",
		});
	});

	it("rejects the end of an interview that is neither of the two", () => {
		const state = buildStateInvitedToTechnical();
		const before = state.toObject();

		const ended = state.apply("interview-ended", { interviewId: chargeId, reason: "covered" });

		expect(ended).toBe(false);
		expect(state.toObject()).toEqual(before);
	});

	it("leaves the closed screening interview alone when its old id comes again", () => {
		const state = buildStateInvitedToTechnical();
		const before = state.toObject();

		expect(state.apply("interview-ended", { interviewId, reason: "covered" })).toBe(false);
		expect(state.toObject()).toEqual(before);
	});

	it("expires when the invitation runs out, and rejects an end that comes after", () => {
		const state = buildStateInvitedToTechnical();

		state.markDeadlinePassed();
		expect(state.technical).toEqual({
			status: "expiring",
			id: TECHNICAL_ID,
			chargeId: TECHNICAL_CHARGE,
		});
		const late = state.apply("interview-ended", { interviewId: TECHNICAL_ID, reason: "covered" });
		expect(late).toBe(false);

		state.markTechnicalClosed();
		expect(state.technical).toEqual({ status: "expired", id: TECHNICAL_ID });
	});

	it("starts a fresh run at the technical interview on a reset, the stages before it over", () => {
		const state = ApplicationState.new({ applicationId });

		expect(state.apply("reset", { to: "technical-interview" })).toBe(true);
		expect(state.toObject()).toEqual({
			applicationId,
			applied: true,
			screened: true,
			interview: { status: "not-invited" },
			assessment: { status: "evaluated" },
			technical: { status: "inviting" },
		});
		expect(phaseOf(state)).toBe("inviting-to-technical");
		expect(state.apply("technical-assigned", {})).toBe(false);
	});

	it("reads a run handed on by a build from before it as not yet assigned", () => {
		const state = ApplicationState.new({
			applicationId,
			carried: {
				applicationId,
				applied: true,
				screened: true,
				assessment: { status: "evaluated" },
			},
		});

		expect(state.technical).toBeNull();
		expect(state.apply("technical-assigned", {})).toBe(true);
	});
});
