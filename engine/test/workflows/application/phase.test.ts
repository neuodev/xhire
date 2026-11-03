import { describe, expect, it } from "vitest";

import { isIdle, isSamePhase } from "@/workflows/application/phase";
import {
	type ApplicationStage,
	ApplicationState,
	type AssessmentRunState,
	type InterviewRunState,
} from "@/workflows/application/state";

const applicationId = "0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90";
const id = "7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c";
const chargeId = "3e2d1c0b-8a9f-4e7d-9c6b-5a4f3e2d1c0b";

/** The phase an application at this stage is in. */
function determinePhaseAt(stage: ApplicationStage) {
	return ApplicationState.from({ applicationId, stage }).determinePhase();
}

/** Every status an interview can be in, its sub-phase the same word, and whether it waits. */
const INTERVIEW_STATUSES: [InterviewRunState, boolean][] = [
	[{ status: "inviting" }, false],
	[{ status: "uninvited" }, true],
	[{ status: "invited", id, chargeId, expiresAt: 1 }, true],
	[{ status: "settling", id, chargeId, reason: "covered" }, false],
	[{ status: "cancelling", id, chargeId }, false],
	[{ status: "completed", id, reason: "covered" }, true],
	[{ status: "expired", id }, true],
];

describe("ApplicationState.determinePhase", () => {
	it("reads analysis as reading, with work to do", () => {
		const phase = determinePhaseAt({ name: "analysis" });

		expect(phase).toEqual({ name: "analysis", sub: "reading" });
		expect(isIdle(phase)).toBe(false);
	});

	it.each(INTERVIEW_STATUSES)(
		"reads a screening interview that is %j, idle: %s",
		(interview, idle) => {
			const phase = determinePhaseAt({ name: "screening", interview });

			expect(phase).toEqual({ name: "screening", sub: interview.status });
			expect(isIdle(phase)).toBe(idle);
		},
	);

	it.each(INTERVIEW_STATUSES)(
		"reads a technical interview that is %j, idle: %s",
		(interview, idle) => {
			const phase = determinePhaseAt({ name: "technical", interview });

			expect(phase).toEqual({ name: "technical", sub: interview.status });
			expect(isIdle(phase)).toBe(idle);
		},
	);

	it.each<[AssessmentRunState, string, boolean]>([
		[{ status: "inviting" }, "inviting", false],
		[buildInvitedAssessment({}), "invited", true],
		[buildInvitedAssessment({ due: true, reminders: 2 }), "reminding", false],
		[buildInvitedAssessment({ due: true, reminders: 3 }), "lapsing", false],
		[buildInvitedAssessment({ dormant: true, reminders: 3 }), "dormant", true],
		[{ status: "holding" }, "holding", false],
		[{ status: "archiving", chargeId }, "archiving", false],
		[{ status: "evaluating", chargeId }, "evaluating", false],
		[{ status: "evaluated" }, "evaluated", true],
	])("reads an assessment that is %j as %s, idle: %s", (assessment, sub, idle) => {
		const phase = determinePhaseAt({ name: "assessment", assessment });

		expect(phase).toEqual({ name: "assessment", sub });
		expect(isIdle(phase)).toBe(idle);
	});
});

describe("isSamePhase", () => {
	it("goes by the name and the sub-phase, never the object", () => {
		const invited = { name: "screening", sub: "invited" } as const;

		expect(isSamePhase(invited, { name: "screening", sub: "invited" })).toBe(true);
		expect(isSamePhase(invited, { name: "technical", sub: "invited" })).toBe(false);
		expect(isSamePhase(invited, { name: "screening", sub: "expired" })).toBe(false);
	});
});

/** An assessment reminded to start, nothing due, with `overrides`. */
function buildInvitedAssessment(
	overrides: Partial<Extract<AssessmentRunState, { status: "invited" }>>,
) {
	return {
		status: "invited",
		type: "start",
		since: 1,
		reminders: 0,
		due: false,
		dormant: false,
		...overrides,
	} satisfies AssessmentRunState;
}
