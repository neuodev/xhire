import { describe, expect, it } from "vitest";

import {
	CallPlanSchema,
	INTERVIEW_END_REASONS,
	INTERVIEW_KINDS,
	InterviewProgressSchema,
	interviewProgress,
	QUESTION_PRIORITIES,
	QUESTION_STATUSES,
	type QuestionStatus,
	SECTION_STATUSES,
	sectionStatus,
} from "@/interview";

/** Enum values are lower kebab-case everywhere (AGENTS.md). */
const KEBAB = /^[a-z]+(-[a-z]+)*$/u;

/** Questions in these statuses, as a section holds them. */
function questions(...statuses: QuestionStatus[]) {
	return statuses.map((status) => ({ status }));
}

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

describe("CallPlanSchema", () => {
	const plan = {
		version: 1,
		model: "claude-sonnet-5-5",
		prompt: "prompts/0b6f/interviews/7c1e/plan.txt",
		createdAt: 1,
		brief: { job: "A backend role on payments.", candidate: "Four years on refunds." },
		sections: [
			{
				name: "culture-fit",
				questions: [
					{
						question: "How do you handle feedback?",
						followUps: ["Tell me about one that changed how you work."],
						listenFor: ["A concrete example."],
						minutes: 2,
						priority: "must",
					},
				],
			},
		],
		plan: { checks: {} },
	};

	it("reads the plan the engine keeps, leaving the model's answer unread", () => {
		expect(CallPlanSchema.parse(plan)).toEqual(plan);
	});

	it("rejects a plan with no brief, or a field it does not know", () => {
		const { brief: _, ...briefless } = plan;
		expect(CallPlanSchema.safeParse(briefless).success).toBe(false);
		expect(CallPlanSchema.safeParse({ ...plan, extra: true }).success).toBe(false);
	});
});
