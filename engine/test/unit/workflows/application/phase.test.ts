import {
	ApplicationIdSchema,
	asTransactionId,
	InterviewIdSchema,
	JobIdSchema,
} from "@xhire/common";
import { describe, expect, it } from "vitest";

import { isIdle, isSamePhase } from "@/workflows/application/phase";
import {
	type ApplicationStageState,
	ApplicationState,
	type AssessmentRunState,
	type InterviewRunState,
} from "@/workflows/application/state";

const applicationId = ApplicationIdSchema.parse("0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90");
const jobId = JobIdSchema.parse("7c9e6679-7425-40de-944b-e07fc1f90ae7");
const id = InterviewIdSchema.parse("7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c");
const chargeId = asTransactionId("3e2d1c0b-8a9f-4e7d-9c6b-5a4f3e2d1c0b");

/** The phase an application at this stage is in. */
function determinePhaseAt(stage: ApplicationStageState) {
	return ApplicationState.from({
		applicationId,
		jobId,
		stage,
		lastReportedPhase: null,
	}).determinePhase();
}

/** What an interview not over keeps, with no look due. */
const LIVE = {
	id,
	reminderCount: 0,
	followUpCount: 0,
	lookAt: 1,
	due: false,
	again: false,
	unknownSince: null,
};

/** Every status either interview can be in, its sub-phase the same word, and whether it waits. */
const STATUSES: [InterviewRunState, boolean][] = [
	[{ status: "inviting" }, false],
	[{ status: "uninvited" }, true],
	[{ status: "invited", ...LIVE }, true],
	[{ status: "started", ...LIVE }, true],
	[{ status: "evaluating", id, since: 1, reason: "covered" }, false],
	[{ status: "summarizing", id, reason: "covered", rest: "evaluated" }, false],
	[{ status: "rendering", id, reason: "covered", rest: "evaluated" }, false],
	[{ status: "cancelling", id }, false],
	[{ status: "evaluated", id, reason: "covered" }, true],
	[{ status: "abandoned", id, reason: "candidate-left" }, true],
	[{ status: "completed", id, reason: "covered" }, true],
	[{ status: "dormant", id }, true],
];

describe("ApplicationState.determinePhase", () => {
	it("reads an analyzed candidate as waiting for the job", () => {
		const phase = determinePhaseAt({ name: "analysis", status: "analyzed" });

		expect(phase).toEqual({ name: "analysis", sub: "analyzed" });
		expect(isIdle(phase)).toBe(true);
	});

	it("reads one left unread as waiting for the job", () => {
		const phase = determinePhaseAt({ name: "analysis", status: "unread" });

		expect(phase).toEqual({ name: "analysis", sub: "unread" });
		expect(isIdle(phase)).toBe(true);
	});

	it("reads analysis as reading, with work to do", () => {
		const phase = determinePhaseAt({ name: "analysis", status: "reading" });

		expect(phase).toEqual({ name: "analysis", sub: "reading" });
		expect(isIdle(phase)).toBe(false);
	});

	it("reads analysis writing its summaries as summarizing, with work to do", () => {
		const phase = determinePhaseAt({ name: "analysis", status: "summarizing", rest: "analyzed" });

		expect(phase).toEqual({ name: "analysis", sub: "summarizing" });
		expect(isIdle(phase)).toBe(false);
	});

	it.each(STATUSES)("reads a screening interview that is %j, idle: %s", (interview, idle) => {
		const phase = determinePhaseAt({ name: "screening", interview });

		expect(phase).toEqual({ name: "screening", sub: interview.status });
		expect(isIdle(phase)).toBe(idle);
	});

	it.each(STATUSES)("reads a technical interview that is %j, idle: %s", (interview, idle) => {
		const phase = determinePhaseAt({ name: "technical", interview });

		expect(phase).toEqual({ name: "technical", sub: interview.status });
		expect(isIdle(phase)).toBe(idle);
	});

	it.each(["invited", "started"] as const)(
		"reads a %s interview with a look due as probing, with work to do",
		(status) => {
			const interview: InterviewRunState = { status, ...LIVE, due: true };
			const phase = determinePhaseAt({ name: "technical", interview });

			expect(phase).toEqual({ name: "technical", sub: "probing" });
			expect(isIdle(phase)).toBe(false);
		},
	);

	it("reads a screening interview with a look due as probing, too", () => {
		const interview: InterviewRunState = { status: "started", ...LIVE, due: true };
		const phase = determinePhaseAt({ name: "screening", interview });

		expect(phase).toEqual({ name: "screening", sub: "probing" });
		expect(isIdle(phase)).toBe(false);
	});

	it.each<[AssessmentRunState, string, boolean]>([
		[{ status: "inviting" }, "inviting", false],
		[buildInvitedAssessment({}), "invited", true],
		[buildInvitedAssessment({ due: true, reminderCount: 2 }), "reminding", false],
		[buildInvitedAssessment({ due: true, reminderCount: 3 }), "lapsing", false],
		[buildInvitedAssessment({ dormant: true, reminderCount: 3 }), "dormant", true],
		[{ status: "pulling" }, "pulling", false],
		[{ status: "submitted" }, "submitted", true],
		[{ status: "holding" }, "holding", false],
		[{ status: "evaluating", chargeId }, "evaluating", false],
		[{ status: "summarizing" }, "summarizing", false],
		[{ status: "evaluated" }, "evaluated", true],
	])("reads an assessment that is %j as %s, idle: %s", (assessment, sub, idle) => {
		const phase = determinePhaseAt({ name: "assessment", assessment });

		expect(phase).toEqual({ name: "assessment", sub });
		expect(isIdle(phase)).toBe(idle);
	});
});

describe("ApplicationState.hasReported", () => {
	const invited = { name: "screening", sub: "invited" } as const;
	const completed = { name: "screening", sub: "completed" } as const;

	/** A state whose job was last told of this phase. */
	function buildReported(lastReportedPhase: typeof invited | null) {
		const stage: ApplicationStageState = { name: "analysis", status: "reading" };
		return ApplicationState.from({ applicationId, jobId, stage, lastReportedPhase });
	}

	it("has reported nothing on a fresh run", () => {
		expect(buildReported(null).hasReported(invited)).toBe(false);
	});

	it("has reported the phase the job was last told of, and no other", () => {
		const state = buildReported(invited);

		expect(state.hasReported(invited)).toBe(true);
		expect(state.hasReported(completed)).toBe(false);
		expect(state.hasReported({ name: "technical", sub: "invited" })).toBe(false);
	});

	it("records a report, and hands it on to the next run", () => {
		const state = buildReported(null);

		state.recordPhaseReported(completed);

		expect(state.hasReported(completed)).toBe(true);
		expect(state.toObject().lastReportedPhase).toEqual(completed);
	});
});

describe("isSamePhase", () => {
	it("goes by the name and the sub-phase, never the object", () => {
		const invited = { name: "screening", sub: "invited" } as const;

		expect(isSamePhase(invited, { name: "screening", sub: "invited" })).toBe(true);
		expect(isSamePhase(invited, { name: "technical", sub: "invited" })).toBe(false);
		expect(isSamePhase(invited, { name: "screening", sub: "dormant" })).toBe(false);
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
		reminderCount: 0,
		due: false,
		dormant: false,
		...overrides,
	} satisfies AssessmentRunState;
}
