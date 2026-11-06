import { describe, expect, it } from "vitest";

import {
	ASSESSMENT_REVIEW_MINUTES,
	HighlightSchema,
	INTERVIEW_END_REASONS,
	INTERVIEW_KINDS,
	InterviewProgressSchema,
	InterviewUpdateSchema,
	interviewProgress,
	isReviewPending,
	QUESTION_PRIORITIES,
	QUESTION_STATUSES,
	type QuestionStatus,
	RepositoryHighlightSchema,
	SECTION_STATUSES,
	sectionStatus,
} from "@/interview";

/** Enum values are lower kebab-case everywhere (AGENTS.md). */
const KEBAB = /^[a-z]+(-[a-z]+)*$/u;

/** Questions in these statuses, as a section holds them. */
function questions(...statuses: QuestionStatus[]) {
	return statuses.map((status) => ({ status }));
}

describe("the assessment review", () => {
	it("takes half of the technical interview's hour", () => {
		expect(ASSESSMENT_REVIEW_MINUTES).toBe(30);
	});
});

describe("interviews", () => {
	it("names its kinds, end reasons, and questions' and sections' statuses in lower kebab-case", () => {
		const values = [
			...INTERVIEW_KINDS,
			...INTERVIEW_END_REASONS,
			...QUESTION_PRIORITIES,
			...QUESTION_STATUSES,
			...SECTION_STATUSES,
		];
		for (const value of values) expect(value).toMatch(KEBAB);
	});
});

describe("sectionStatus", () => {
	it("is pending until one of its questions is reached", () => {
		expect(sectionStatus(questions("pending", "pending"))).toBe("pending");
	});

	it("is in progress while a question is asked, or some are finished and some not reached", () => {
		expect(sectionStatus(questions("in-progress", "pending"))).toBe("in-progress");
		expect(sectionStatus(questions("done", "pending"))).toBe("in-progress");
		expect(sectionStatus(questions("skipped", "in-progress"))).toBe("in-progress");
	});

	it("is done once every question is done or skipped, or when it has none", () => {
		expect(sectionStatus(questions("done", "skipped"))).toBe("done");
		expect(sectionStatus(questions("skipped"))).toBe("done");
		expect(sectionStatus([])).toBe("done");
	});
});

describe("isReviewPending", () => {
	it("is pending while the plan has a question not done or skipped", () => {
		expect(isReviewPending([{ questions: questions("done", "pending") }])).toBe(true);
		expect(isReviewPending([{ questions: questions("in-progress") }])).toBe(true);
	});

	it("is over once every question is done or skipped, and never pending with no plan", () => {
		const finished = [{ questions: questions("done") }, { questions: questions("skipped") }];

		expect(isReviewPending(finished)).toBe(false);
		expect(isReviewPending([])).toBe(false);
	});
});

describe("interviewProgress", () => {
	it("gives each section's name and status, in order, and never its questions", () => {
		const progress = interviewProgress([
			{ name: "resume-walkthrough", questions: questions("done") },
			{ name: "culture-fit", questions: questions("in-progress", "pending") },
			{ name: "past-situations", questions: questions("pending") },
		]);

		expect(progress).toEqual({
			sections: [
				{ name: "resume-walkthrough", status: "done" },
				{ name: "culture-fit", status: "in-progress" },
				{ name: "past-situations", status: "pending" },
			],
		});
		expect(InterviewProgressSchema.parse(progress)).toEqual(progress);
	});
});

describe("HighlightSchema", () => {
	const highlight = { start: 7, end: 8 };

	it("reads lines", () => {
		expect(HighlightSchema.parse(highlight)).toEqual(highlight);
	});

	it.each([
		["a line before the first", { ...highlight, start: 0 }],
		["part of a line", { ...highlight, end: 8.5 }],
		["the code itself", { ...highlight, code: "print(1)" }],
	])("rejects %s", (_, message) => {
		expect(HighlightSchema.safeParse(message).success).toBe(false);
	});
});

describe("InterviewUpdateSchema", () => {
	it("reads the progress, and the end with its reason", () => {
		const progress = { kind: "progress", sections: [{ name: "culture-fit", status: "done" }] };
		const ended = { kind: "ended", reason: "out-of-time" };

		expect(InterviewUpdateSchema.parse(progress)).toEqual(progress);
		expect(InterviewUpdateSchema.parse(ended)).toEqual(ended);
		expect(InterviewUpdateSchema.safeParse({ kind: "ended", reason: "bored" }).success).toBe(false);
	});

	it("reads the time left, never below none", () => {
		const clock = { kind: "clock", remaining: 330_000 };

		expect(InterviewUpdateSchema.parse(clock)).toEqual(clock);
		expect(InterviewUpdateSchema.safeParse({ kind: "clock", remaining: -1 }).success).toBe(false);
	});

	it("reads the end of the assessment review", () => {
		const ended = { kind: "assessment-review-ended" };

		expect(InterviewUpdateSchema.parse(ended)).toEqual(ended);
	});
});

describe("RepositoryHighlightSchema", () => {
	const highlight = { path: "src/limiter.ts", start: 42, end: 67 };

	it("reads the same lines as a highlight in the candidate's code, and the file they are in", () => {
		expect(RepositoryHighlightSchema.parse(highlight)).toEqual(highlight);
		expect(RepositoryHighlightSchema.safeParse({ start: 42, end: 67 }).success).toBe(false);
		expect(RepositoryHighlightSchema.safeParse({ ...highlight, path: "" }).success).toBe(false);
		expect(RepositoryHighlightSchema.safeParse({ ...highlight, start: 0 }).success).toBe(false);
	});

	it("is not a highlight in the candidate's code, which has no files to name", () => {
		expect(HighlightSchema.safeParse(highlight).success).toBe(false);
	});
});
