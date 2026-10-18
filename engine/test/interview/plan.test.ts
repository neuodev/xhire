import { plan, question } from "@test/interview/fixtures";
import { describe, expect, it } from "vitest";

import { outputFormat } from "@/clients/anthropic";
import { FIXED_MUST_MINUTES, FIXED_SECTIONS } from "@/interview/fixed";
import {
	callPlan,
	callSections,
	MUST_MINUTES,
	PLAN_MUST_MINUTES,
	PLANNED_SECTIONS,
	PlanSchema,
	planKey,
	review,
} from "@/interview/plan";

describe("PlanSchema", () => {
	it("reads a plan, and asks its fields in ARQ's order: recap, evidence, answer, checks", () => {
		expect(PlanSchema.parse(plan())).toEqual(plan());

		const { schema } = outputFormat(PlanSchema);
		expect(Object.keys(schema.properties ?? {})).toEqual([
			"jobInMyOwnWords",
			"candidateInMyOwnWords",
			"roles",
			"projects",
			"claimsToCheck",
			"sections",
			"checks",
		]);
	});

	it("has Sonnet plan only the sections that depend on the candidate, each a required key", () => {
		expect(PLANNED_SECTIONS).toEqual([
			"resume-walkthrough",
			"technical-skills",
			"ai-in-daily-work",
		]);
		const { "ai-in-daily-work": _, ...missing } = plan().sections;
		expect(PlanSchema.safeParse({ ...plan(), sections: missing }).success).toBe(false);
	});

	it("leaves Sonnet what our fixed sections leave of the call's must minutes: 13 − 7 = 6", () => {
		expect(FIXED_MUST_MINUTES).toBe(7);
		expect(PLAN_MUST_MINUTES).toBe(MUST_MINUTES - FIXED_MUST_MINUTES);
	});
});

describe("planKey", () => {
	it("keeps the plan under the application and the interview", () => {
		expect(planKey("0b6f", "7c1e")).toBe("interviews/0b6f/7c1e/plan.json");
	});
});

describe("review", () => {
	it("keeps a plan that breaks no rule", () => {
		expect(review(plan())).toEqual([]);
	});

	it("rejects a plan whose checks the model failed, with the model's reason", () => {
		const checks = {
			...plan().checks,
			grounded: { rationale: "The AI question is generic.", isSatisfied: false },
		};

		expect(review(plan({ checks }))).toEqual([
			{ key: "grounded", rationale: "The AI question is generic." },
		]);
	});

	it("rejects must questions that overrun, whatever the model said", () => {
		// 3 + 2 + 1 = 6, plus a second must walkthrough question of 3: 9 of 6.
		const sections = {
			...plan().sections,
			"resume-walkthrough": { questions: [question("refunds", 3), question("payouts", 3)] },
		};

		expect(review(plan({ sections }))).toEqual([
			{
				key: "must-minutes",
				rationale: `Your must questions take 9 minutes, of at most ${PLAN_MUST_MINUTES}.`,
			},
		]);
	});

	it("rejects a question of no minutes, or more than five", () => {
		const sections = {
			...plan().sections,
			"ai-in-daily-work": { questions: [question("tooling", 0)] },
			"technical-skills": { questions: [question("ledger", 2), question("queues", 6, "if-time")] },
		};

		expect(review(plan({ sections })).map(({ key }) => key)).toEqual(["question-minutes"]);
	});

	it("rejects a section with no question", () => {
		const sections = { ...plan().sections, "technical-skills": { questions: [] } };

		expect(review(plan({ sections }))).toContainEqual({
			key: "every-section-asks",
			rationale: "Sections with no question: technical-skills.",
		});
	});

	it("rejects a walkthrough that does not open with a must question", () => {
		const sections = {
			...plan().sections,
			"resume-walkthrough": { questions: [question("refunds", 3, "if-time")] },
		};

		expect(review(plan({ sections })).map(({ key }) => key)).toEqual(["walkthrough-opens"]);
	});
});

describe("callPlan", () => {
	it("holds Sonnet's sections in order, then our fixed ones", () => {
		const sections = callPlan(plan());

		expect(sections.map(({ name }) => name)).toEqual([
			"resume-walkthrough",
			"technical-skills",
			"ai-in-daily-work",
			"culture-fit",
			"past-situations",
		]);
		expect(sections.slice(PLANNED_SECTIONS.length)).toEqual(FIXED_SECTIONS);
		expect(sections.at(0)?.questions).toEqual([
			{
				question: "How did you approach refunds at Paymob?",
				followUps: ["Why that way?", "What would you change?"],
				listenFor: ["Concrete numbers and her own part in it."],
				minutes: 3,
				priority: "must",
			},
		]);
	});

	it("asks Mathew Lodge's three questions as he asks them, and fits the call's must minutes", () => {
		const situations = callPlan(plan()).find(({ name }) => name === "past-situations");

		expect(situations?.questions.map(({ question }) => question.split(".").at(0))).toEqual([
			"Describe a time when a seemingly straightforward task revealed unexpected technical complexities",
			"Share an example of an architectural decision you made, such as choosing a data structure, designing a module, or optimizing performance, that had a long-term impact",
			"Describe a time you transformed a specific use case into a reusable abstraction, library, or internal tool",
		]);
		const must = callPlan(plan())
			.flatMap(({ questions }) => questions)
			.filter(({ priority }) => priority === "must")
			.reduce((sum, { minutes }) => sum + minutes, 0);
		expect(must).toBe(MUST_MINUTES);
	});
});

describe("callSections", () => {
	it("gives each section and question its position, each named by `id`", () => {
		let next = 0;
		const id = () => `id-${next++}`;

		const sections = callSections(callPlan(plan()), id);

		expect(sections.map(({ name, position }) => [name, position])).toEqual([
			["resume-walkthrough", 0],
			["technical-skills", 1],
			["ai-in-daily-work", 2],
			["culture-fit", 3],
			["past-situations", 4],
		]);
		expect(sections.at(1)).toEqual({
			id: "id-2",
			name: "technical-skills",
			position: 1,
			questions: [
				{
					id: "id-3",
					position: 0,
					question: "How did you approach ledger at Paymob?",
					priority: "must",
					minutes: 2,
				},
				{
					id: "id-4",
					position: 1,
					question: "How did you approach currency rounding at Paymob?",
					priority: "if-time",
					minutes: 3,
				},
			],
		});
		const ids = sections.flatMap(({ id, questions }) => [
			id,
			...questions.map((asked) => asked.id),
		]);
		expect(new Set(ids).size).toBe(next);
	});
});
