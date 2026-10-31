import type { ApplicationEvent } from "@xhire/workflows";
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
	const state = ApplicationState.initial(applicationId);
	state.apply({ kind: "applied" });
	state.markScreened();
	state.markInterviewInvited({ id: interviewId, chargeId, expiresAt: EXPIRES_AT });
	return state;
}

describe("ApplicationState", () => {
	it("starts a run with nothing happened", () => {
		expect(ApplicationState.initial(applicationId).toObject()).toEqual({
			applicationId,
			applied: false,
			screened: false,
			interview: null,
			assessment: null,
		});
	});

	it("applies applied at once", () => {
		const state = ApplicationState.initial(applicationId);

		expect(state.apply({ kind: "applied" })).toBe(true);
		expect(state.applied).toBe(true);
	});

	it("rejects a second applied, changing nothing, so the candidate is not screened again", () => {
		const state = ApplicationState.initial(applicationId);
		state.apply({ kind: "applied" });
		state.markScreened();
		const before = state.toObject();

		expect(state.apply({ kind: "applied" })).toBe(false);
		expect(state.toObject()).toEqual(before);
	});

	it("hands the next run everything it knows", () => {
		const state = invited();

		expect(ApplicationState.from(state.toObject()).toObject()).toEqual(state.toObject());
	});

	it("reads a run handed on by a build from before interviews as not yet invited", () => {
		const state = ApplicationState.from({ applicationId, applied: true, screened: true });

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
		const ended: ApplicationEvent = { kind: "interview-ended", interviewId, reason: "covered" };

		expect(state.apply(ended)).toBe(true);
		expect(state.interview).toEqual({
			status: "ending",
			id: interviewId,
			chargeId,
			reason: "covered",
		});
		expect(state.deadline).toBeNull();
		expect(state.apply(ended)).toBe(false);

		state.markInterviewClosed();
		expect(state.interview).toEqual({ status: "completed", id: interviewId, reason: "covered" });
		expect(state.apply(ended)).toBe(false);
	});

	it("rejects the end of an interview it did not invite to", () => {
		const state = invited();
		const before = state.toObject();

		expect(state.apply({ kind: "interview-ended", interviewId: chargeId, reason: "covered" })).toBe(
			false,
		);
		expect(state.toObject()).toEqual(before);

		const uninvited = ApplicationState.initial(applicationId);
		expect(uninvited.apply({ kind: "interview-ended", interviewId, reason: "covered" })).toBe(
			false,
		);
	});

	it("expires when the invitation runs out, and rejects an end that comes after", () => {
		const state = invited();

		state.markDeadlinePassed();
		expect(state.interview).toEqual({ status: "expiring", id: interviewId, chargeId });
		expect(state.apply({ kind: "interview-ended", interviewId, reason: "covered" })).toBe(false);

		state.markInterviewClosed();
		expect(state.interview).toEqual({ status: "expired", id: interviewId });
	});

	it("expires only an invited interview, and closes only one ending or expiring", () => {
		const state = invited();
		state.apply({ kind: "interview-ended", interviewId, reason: "out-of-time" });

		state.markDeadlinePassed();
		expect(state.interview?.status).toBe("ending");

		const notInvited = ApplicationState.initial(applicationId);
		notInvited.markInterviewNotInvited();
		notInvited.markInterviewClosed();
		notInvited.markDeadlinePassed();
		expect(notInvited.interview).toEqual({ status: "not-invited" });
		expect(notInvited.deadline).toBeNull();
	});

	it("starts a fresh run at the screening interview on a reset: screened, not yet invited", () => {
		const state = ApplicationState.initial(applicationId);

		expect(state.apply({ kind: "reset", to: "screening-interview" })).toBe(true);
		expect(state.toObject()).toEqual({
			applicationId,
			applied: true,
			screened: true,
			interview: null,
			assessment: null,
		});
		expect(state.apply({ kind: "applied" })).toBe(false);
	});

	it("starts a fresh run at candidate analysis on a reset: applied, not yet screened", () => {
		const state = ApplicationState.initial(applicationId);

		expect(state.apply({ kind: "reset", to: "candidate-analysis" })).toBe(true);
		expect(state.toObject()).toEqual({
			applicationId,
			applied: true,
			screened: false,
			interview: null,
			assessment: null,
		});
		expect(state.apply({ kind: "applied" })).toBe(false);
	});

	it("starts a fresh run at the assessment on a reset: interview over, assigned, not yet invited", () => {
		const state = ApplicationState.initial(applicationId);

		expect(state.apply({ kind: "reset", to: "assessment" })).toBe(true);
		expect(state.toObject()).toEqual({
			applicationId,
			applied: true,
			screened: true,
			interview: { status: "not-invited" },
			assessment: { status: "inviting" },
		});
		expect(phaseOf(state)).toBe("inviting-to-assessment");
		expect(state.apply({ kind: "assessment-assigned" })).toBe(false);
	});

	it("starts a fresh run invited to a reopened interview, its plan kept, waiting for the call", () => {
		const state = ApplicationState.initial(applicationId);
		const reopened = {
			kind: "interview-reopened",
			interviewId: "7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c",
			chargeId: "3d2c1b0a-9f8e-4d7c-b6a5-4f3e2d1c0b9a",
			expiresAt: 1_700_000_000_000,
		} as const;

		expect(state.apply(reopened)).toBe(true);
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
		});
		expect(phaseOf(state)).toBe("invited");
		expect(state.deadline).toBe(reopened.expiresAt);
		// Already started: neither another reopening nor a reset goes on beside it.
		expect(state.apply(reopened)).toBe(false);
		expect(state.apply({ kind: "reset", to: "screening-interview" })).toBe(false);
	});

	it("rejects a reset on a run that has done anything, changing nothing", () => {
		const state = invited();
		const before = state.toObject();

		expect(state.apply({ kind: "reset", to: "screening-interview" })).toBe(false);
		expect(state.apply({ kind: "reset", to: "candidate-analysis" })).toBe(false);
		expect(state.apply({ kind: "reset", to: "assessment" })).toBe(false);
		expect(state.toObject()).toEqual(before);

		const reset = ApplicationState.initial(applicationId);
		reset.apply({ kind: "reset", to: "screening-interview" });
		expect(reset.apply({ kind: "reset", to: "screening-interview" })).toBe(false);
	});
});

/** When the assessment was assigned, and when the candidate opened it, in ms. */
const ASSIGNED_AT = 1_000;
const OPENED_AT = 5_000;

/** A state whose interview is over, its assessment assigned at ASSIGNED_AT. */
function assessing(): ApplicationState {
	const state = invited();
	state.apply({ kind: "interview-ended", interviewId, reason: "covered" });
	state.markInterviewClosed();
	state.apply({ kind: "assessment-assigned" });
	state.markAssessmentInvited(ASSIGNED_AT);
	return state;
}

describe("ApplicationState's assessment", () => {
	it("is assigned once, and only once the interview is over", () => {
		const open = invited();
		expect(open.apply({ kind: "assessment-assigned" })).toBe(false);

		const over = ApplicationState.initial(applicationId);
		over.markInterviewNotInvited();
		expect(over.apply({ kind: "assessment-assigned" })).toBe(true);
		expect(over.assessment).toEqual({ status: "inviting" });
		expect(over.apply({ kind: "assessment-assigned" })).toBe(false);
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

		expect(state.apply({ kind: "assessment-opened", openedAt: OPENED_AT })).toBe(true);
		expect(state.assessment).toMatchObject({ line: "submit", since: OPENED_AT, reminders: 0 });
		expect(state.deadline).toBe(OPENED_AT + REMINDER_INTERVAL_MS);
		expect(state.apply({ kind: "assessment-opened", openedAt: OPENED_AT + 1 })).toBe(false);
	});

	it("ignores a reminder sent on a line the candidate moved past while it was sent", () => {
		const state = assessing();
		state.markDeadlinePassed();
		state.apply({ kind: "assessment-opened", openedAt: OPENED_AT });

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

		expect(state.apply({ kind: "assessment-opened", openedAt: OPENED_AT })).toBe(true);
		expect(state.deadline).toBeNull();
		expect(state.apply({ kind: "assessment-submitted" })).toBe(true);
	});

	it("holds the charge once submitted, once, then archives the repository and evaluates it", () => {
		const state = assessing();
		state.apply({ kind: "assessment-opened", openedAt: OPENED_AT });

		expect(state.apply({ kind: "assessment-submitted" })).toBe(true);
		expect(state.assessment).toEqual({ status: "holding" });
		expect(state.deadline).toBeNull();
		expect(state.apply({ kind: "assessment-submitted" })).toBe(false);

		state.markAssessmentCharged(chargeId);
		expect(state.assessment).toEqual({ status: "archiving", chargeId });

		state.markAssessmentArchived();
		expect(state.assessment).toEqual({ status: "evaluating", chargeId });

		state.markAssessmentEvaluated();
		expect(state.assessment).toEqual({ status: "evaluated" });
	});
});
