import type { ApplicationEvent } from "@xhire/workflows";
import { describe, expect, it } from "vitest";

import { ApplicationState } from "@/workflows/application/state";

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
	state.markInvited({ id: interviewId, chargeId, expiresAt: EXPIRES_AT });
	return state;
}

describe("ApplicationState", () => {
	it("starts a run with nothing happened", () => {
		expect(ApplicationState.initial(applicationId).toObject()).toEqual({
			applicationId,
			applied: false,
			screened: false,
			interview: null,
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

		state.markClosed();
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

		state.markExpiring();
		expect(state.interview).toEqual({ status: "expiring", id: interviewId, chargeId });
		expect(state.apply({ kind: "interview-ended", interviewId, reason: "covered" })).toBe(false);

		state.markClosed();
		expect(state.interview).toEqual({ status: "expired", id: interviewId });
	});

	it("expires only an invited interview, and closes only one ending or expiring", () => {
		const state = invited();
		state.apply({ kind: "interview-ended", interviewId, reason: "out-of-time" });

		state.markExpiring();
		expect(state.interview?.status).toBe("ending");

		const notInvited = ApplicationState.initial(applicationId);
		notInvited.markNotInvited();
		notInvited.markClosed();
		notInvited.markExpiring();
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
		});
		expect(state.apply({ kind: "applied" })).toBe(false);
	});

	it("rejects a reset on a run that has done anything, changing nothing", () => {
		const state = invited();
		const before = state.toObject();

		expect(state.apply({ kind: "reset", to: "screening-interview" })).toBe(false);
		expect(state.apply({ kind: "reset", to: "candidate-analysis" })).toBe(false);
		expect(state.toObject()).toEqual(before);

		const reset = ApplicationState.initial(applicationId);
		reset.apply({ kind: "reset", to: "screening-interview" });
		expect(reset.apply({ kind: "reset", to: "screening-interview" })).toBe(false);
	});
});
