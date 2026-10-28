import { describe, expect, it } from "vitest";

import { isIdle, phaseOf } from "@/workflows/application/phase";
import {
	ApplicationState,
	type InterviewRunState,
	type SubmissionRunState,
} from "@/workflows/application/state";

const applicationId = "0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90";
const id = "7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c";
const chargeId = "3e2d1c0b-8a9f-4e7d-9c6b-5a4f3e2d1c0b";

describe("phaseOf", () => {
	it.each([
		[{ applied: false, screened: false }, "awaiting-application", true],
		[{ applied: true, screened: false }, "screening", false],
		[{ applied: true, screened: true }, "inviting", false],
	])("reads %j as %s, idle: %s", (flags, phase, idle) => {
		const worked = phaseOf(ApplicationState.from({ applicationId, ...flags, interview: null }));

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
			const state = ApplicationState.from({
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

	it.each<[SubmissionRunState, string, boolean]>([
		[{ status: "inviting" }, "inviting-to-assessment", false],
		[invitedSubmission({}), "assessing", true],
		[invitedSubmission({ due: true, reminders: 2 }), "reminding", false],
		[invitedSubmission({ due: true, reminders: 3 }), "marking-dormant", false],
		[invitedSubmission({ dormant: true, reminders: 3 }), "assessing", true],
		[{ status: "holding" }, "holding-assessment", false],
		[{ status: "archiving", chargeId }, "archiving-assessment", false],
		[{ status: "submitted", chargeId }, "assessment-submitted", true],
	])("reads an application whose submission is %j as %s, idle: %s", (submission, phase, idle) => {
		const state = ApplicationState.from({
			applicationId,
			applied: true,
			screened: true,
			interview: { status: "completed", id, reason: "covered" },
			submission,
		});
		const worked = phaseOf(state);

		expect(worked).toBe(phase);
		expect(isIdle(worked)).toBe(idle);
	});
});

/** A submission reminded to start, nothing due, with `overrides`. */
function invitedSubmission(overrides: Partial<Extract<SubmissionRunState, { status: "invited" }>>) {
	return {
		status: "invited",
		line: "start",
		since: 1,
		reminders: 0,
		due: false,
		dormant: false,
		...overrides,
	} satisfies SubmissionRunState;
}
