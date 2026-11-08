import { EXPIRES_AT, interview } from "@test/application";
import { newApplicationId, route } from "@xhire/common";
import type { AssessmentSubmission } from "@xhire/db/schemas";
import { describe, expect, it } from "vitest";

import {
	type Journey,
	readApplicationStatus,
	readAssessmentReach,
	readCurrentStage,
	readInterviewReach,
	readJourney,
	readNextStep,
	readProgress,
	readStageStatus,
	readStanding,
} from "@/applications/progress";

const APPLICATION = newApplicationId();

/** The moment the progress is read at, before EXPIRES_AT. */
const NOW = 1_000;

/** Where an interview is held. */
const HREF = "/c/applications/a/interview/screening";

/** The assessment, assigned, submitted at `submittedAt` (null: not yet). */
function submission(submittedAt: number | null): AssessmentSubmission {
	return {
		applicationId: APPLICATION,
		assignedAt: 0,
		openedAt: null,
		submittedAt,
		repositoryUrl: null,
		dormantAt: null,
	};
}

/** How far an interview reached, by name. */
const INTERVIEWS = {
	none: { standing: "not-invited" },
	ready: { standing: "open", expiresAt: EXPIRES_AT, href: HREF, started: false },
	stopped: { standing: "open", expiresAt: EXPIRES_AT, href: HREF, started: true },
	expired: { standing: "dormant", expiresAt: EXPIRES_AT },
	finished: { standing: "completed", endedAt: 1_500 },
} as const;

/** How far the assessment reached, by name. */
const ASSESSMENTS = {
	none: { standing: "not-invited" },
	open: { standing: "open", href: "/c/applications/a/assessment" },
	review: { standing: "in-review", submittedAt: 1_200 },
	passed: { standing: "passed", submittedAt: 1_200 },
} as const;

/** A journey: the screening interview, the assessment and the technical interview each as named. */
function journey(
	screening: keyof typeof INTERVIEWS,
	assessment: keyof typeof ASSESSMENTS = "none",
	technical: keyof typeof INTERVIEWS = "none",
): Journey {
	return {
		screening: INTERVIEWS[screening],
		assessment: ASSESSMENTS[assessment],
		technical: INTERVIEWS[technical],
	};
}

describe("readInterviewReach", () => {
	it("reads how far each interview reached", () => {
		expect(readInterviewReach(null, NOW, HREF)).toEqual(INTERVIEWS.none);
		expect(readInterviewReach(interview(), NOW, HREF)).toEqual(INTERVIEWS.ready);
		expect(readInterviewReach(interview({ startedAt: 10 }), NOW, HREF)).toEqual(INTERVIEWS.stopped);
		expect(readInterviewReach(interview(), EXPIRES_AT, HREF)).toEqual(INTERVIEWS.expired);
		const completed = interview({ status: "completed", endedAt: 1_500, endReason: "covered" });
		expect(readInterviewReach(completed, NOW, HREF)).toEqual(INTERVIEWS.finished);
	});

	it("refuses a completed interview with no end", () => {
		const unended = interview({ status: "completed" });

		expect(() => readInterviewReach(unended, NOW, HREF)).toThrow("unended");
	});
});

describe("readAssessmentReach", () => {
	it("reads the assessment before it is assigned, open, and in review", () => {
		const href = ASSESSMENTS.open.href;
		const before = { technical: null, href };

		expect(readAssessmentReach({ ...before, submission: null })).toEqual(ASSESSMENTS.none);
		expect(readAssessmentReach({ ...before, submission: submission(null) })).toEqual(
			ASSESSMENTS.open,
		);
		expect(readAssessmentReach({ ...before, submission: submission(1_200) })).toEqual(
			ASSESSMENTS.review,
		);
	});

	it("reads a submitted assessment as passed once the candidate is invited to the technical", () => {
		const reach = readAssessmentReach({
			submission: submission(1_200),
			technical: interview(),
			href: ASSESSMENTS.open.href,
		});

		expect(reach).toEqual(ASSESSMENTS.passed);
	});
});

describe("readJourney", () => {
	it("reads each stage of the application, leading to its page", () => {
		const read = readJourney({
			application: {
				id: APPLICATION,
				screening: interview({ status: "completed", endedAt: 1_500, endReason: "covered" }),
				submission: submission(null),
				technical: null,
			},
			now: NOW,
		});

		expect(read).toEqual({
			screening: INTERVIEWS.finished,
			assessment: { standing: "open", href: route("cAssessment", { id: APPLICATION }) },
			technical: INTERVIEWS.none,
		});
	});
});

describe("readProgress and readStanding", () => {
	it("goes by the latest stage the candidate is invited to", () => {
		expect(readProgress(journey("finished", "review", "finished"))).toEqual({
			done: "technical",
			current: null,
		});
		expect(readProgress(journey("finished", "review", "ready"))).toEqual({
			done: "assessment",
			current: "technical",
		});
		expect(readProgress(journey("finished", "open"))).toEqual({
			done: "screening",
			current: "assessment",
		});
		expect(readProgress(journey("finished", "review"))).toEqual({
			done: "screening",
			current: "assessment",
			review: true,
		});
		expect(readProgress(journey("none"))).toEqual({ done: "applied", current: "analysis" });
	});

	it("marks each stage done, current, in review or next", () => {
		const open = readProgress(journey("ready"));
		const review = readProgress(journey("finished", "review"));

		expect(readStanding("analysis", open)).toBe("done");
		expect(readStanding("screening", open)).toBe("current");
		expect(readStanding("assessment", open)).toBe("next");
		expect(readStanding("assessment", review)).toBe("in-review");
	});
});

describe("readCurrentStage", () => {
	it("groups by the latest stage reached, under way or over", () => {
		expect(readCurrentStage(journey("finished", "review", "expired"))).toBe("technical");
		expect(readCurrentStage(journey("finished", "review"))).toBe("assessment");
		expect(readCurrentStage(journey("expired"))).toBe("screening");
		expect(readCurrentStage(journey("none"))).toBe("analysis");
	});
});

describe("readApplicationStatus", () => {
	it("reads each status as the icon its row shows", () => {
		expect(readApplicationStatus({ kind: "analyzing" })).toBe("in-progress");
		expect(readApplicationStatus({ kind: "ready", until: EXPIRES_AT })).toBe("todo");
		expect(readApplicationStatus({ kind: "stopped", until: EXPIRES_AT })).toBe("in-progress");
		expect(readApplicationStatus({ kind: "expired", on: EXPIRES_AT })).toBe("backlog");
		expect(readApplicationStatus({ kind: "finished", on: EXPIRES_AT })).toBe("done");
		expect(readApplicationStatus({ kind: "assigned" })).toBe("todo");
		expect(readApplicationStatus({ kind: "in-review", since: NOW })).toBe("in-review");
	});
});

describe("readStageStatus", () => {
	it("says where the latest stage stands", () => {
		expect(readStageStatus(journey("none"))).toEqual({ kind: "analyzing" });
		expect(readStageStatus(journey("ready"))).toEqual({ kind: "ready", until: EXPIRES_AT });
		expect(readStageStatus(journey("stopped"))).toEqual({ kind: "stopped", until: EXPIRES_AT });
		expect(readStageStatus(journey("expired"))).toEqual({ kind: "expired", on: EXPIRES_AT });
		expect(readStageStatus(journey("finished"))).toEqual({ kind: "finished", on: 1_500 });
		expect(readStageStatus(journey("finished", "open"))).toEqual({ kind: "assigned" });
		expect(readStageStatus(journey("finished", "review"))).toEqual({
			kind: "in-review",
			since: 1_200,
		});
		expect(readStageStatus(journey("finished", "review", "finished"))).toEqual({
			kind: "finished",
			on: 1_500,
		});
	});
});

describe("readNextStep", () => {
	it("starts or continues an open interview, in its latest stage", () => {
		expect(readNextStep(journey("ready"))).toEqual({ action: "start-screening", href: HREF });
		expect(readNextStep(journey("stopped"))).toEqual({ action: "continue-screening", href: HREF });
		expect(readNextStep(journey("finished", "review", "ready"))).toEqual({
			action: "start-technical",
			href: HREF,
		});
		expect(readNextStep(journey("finished", "review", "stopped"))).toEqual({
			action: "continue-technical",
			href: HREF,
		});
	});

	it("opens the assessment while it is to do", () => {
		expect(readNextStep(journey("finished", "open"))).toEqual({
			action: "open-assessment",
			href: ASSESSMENTS.open.href,
		});
	});

	it("has nothing to do under analysis, in review, expired or finished", () => {
		expect(readNextStep(journey("none"))).toBeNull();
		expect(readNextStep(journey("ready", "review"))).toBeNull();
		expect(readNextStep(journey("expired"))).toBeNull();
		expect(readNextStep(journey("finished", "review", "finished"))).toBeNull();
	});
});
