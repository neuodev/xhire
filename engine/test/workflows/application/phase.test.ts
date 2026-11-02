import { describe, expect, it } from "vitest";

import { isIdle, phaseOf } from "@/workflows/application/phase";
import {
	type ApplicationRunState,
	ApplicationState,
	type AssessmentRunState,
	type InterviewRunState,
	type TechnicalRunState,
} from "@/workflows/application/state";

const applicationId = "0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90";
const id = "7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c";
const chargeId = "3e2d1c0b-8a9f-4e7d-9c6b-5a4f3e2d1c0b";

/** The state as a previous run handed it on. */
function carriedState(carried: ApplicationRunState): ApplicationState {
	return ApplicationState.new({ applicationId, carried });
}

describe("phaseOf", () => {
	it.each([
		[{ applied: false, screened: false }, "awaiting-application", true],
		[{ applied: true, screened: false }, "screening", false],
		[{ applied: true, screened: true }, "inviting", false],
	])("reads %j as %s, idle: %s", (flags, phase, idle) => {
		const worked = phaseOf(carriedState({ applicationId, ...flags, interview: null }));

		expect(worked).toBe(phase);
		expect(isIdle(worked)).toBe(idle);
	});

	it.each<[InterviewRunState, string, boolean]>([
		[{ status: "not-invited" }, "not-invited", true],
		[{ status: "invited", id, chargeId, expiresAt: 1 }, "invited", true],
		[{ status: "ending", id, chargeId, reason: "covered" }, "ending-interview", false],
		[{ status: "expiring", id, chargeId }, "expiring-interview", false],
		[{ status: "completed", id, reason: "covered" }, "interviewed", true],
		[{ status: "expired", id }, "interview-expired", true],
	])(
		"reads a screened application whose interview is %j as %s, idle: %s",
		(interview, phase, idle) => {
			const state = carriedState({
				applicationId,
				applied: true,
				screened: true,
				interview,
			});
			const worked = phaseOf(state);

			expect(worked).toBe(phase);
			expect(isIdle(worked)).toBe(idle);
		},
	);

	it.each<[AssessmentRunState, string, boolean]>([
		[{ status: "inviting" }, "inviting-to-assessment", false],
		[invitedAssessment({}), "assessing", true],
		[invitedAssessment({ due: true, reminders: 2 }), "reminding", false],
		[invitedAssessment({ due: true, reminders: 3 }), "marking-dormant", false],
		[invitedAssessment({ dormant: true, reminders: 3 }), "assessing", true],
		[{ status: "holding" }, "holding-assessment-charge", false],
		[{ status: "archiving", chargeId }, "archiving-assessment", false],
		[{ status: "evaluating", chargeId }, "evaluating-assessment", false],
		[{ status: "evaluated" }, "assessment-evaluated", true],
	])("reads an application whose assessment is %j as %s, idle: %s", (assessment, phase, idle) => {
		const state = carriedState({
			applicationId,
			applied: true,
			screened: true,
			interview: { status: "completed", id, reason: "covered" },
			assessment,
		});
		const worked = phaseOf(state);

		expect(worked).toBe(phase);
		expect(isIdle(worked)).toBe(idle);
	});

	it.each<[TechnicalRunState, string, boolean]>([
		[{ status: "inviting" }, "inviting-to-technical", false],
		[{ status: "not-invited" }, "technical-not-invited", true],
		[{ status: "invited", id, chargeId, expiresAt: 1 }, "technical-invited", true],
		[{ status: "ending", id, chargeId, reason: "covered" }, "ending-technical", false],
		[{ status: "expiring", id, chargeId }, "expiring-technical", false],
		[{ status: "completed", id, reason: "covered" }, "technical-interviewed", true],
		[{ status: "expired", id }, "technical-expired", true],
	])(
		"reads an application whose technical interview is %j as %s, idle: %s",
		(technical, phase, idle) => {
			const state = carriedState({
				applicationId,
				applied: true,
				screened: true,
				interview: { status: "completed", id, reason: "covered" },
				assessment: { status: "evaluated" },
				technical,
			});
			const worked = phaseOf(state);

			expect(worked).toBe(phase);
			expect(isIdle(worked)).toBe(idle);
		},
	);
});

/** An assessment reminded to start, nothing due, with `overrides`. */
function invitedAssessment(overrides: Partial<Extract<AssessmentRunState, { status: "invited" }>>) {
	return {
		status: "invited",
		line: "start",
		since: 1,
		reminders: 0,
		due: false,
		dormant: false,
		...overrides,
	} satisfies AssessmentRunState;
}
