import { ORDER, plan, section } from "@test/interview/fixtures";
import { describe, expect, it } from "vitest";

import { outputFormat } from "@/clients/anthropic";
import { INTERVIEW_SECTIONS, MUST_MINUTES, PlanSchema, planKey, review } from "@/interview/plan";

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
			"order",
			"checks",
		]);
	});

	it("has every interview section as a required key, in the order they are usually held", () => {
		expect(INTERVIEW_SECTIONS).toEqual([
			"resume-walkthrough",
			"technical-skills",
			"ai-in-daily-work",
			"feedback",
			"working-environment",
			"unexpected-challenge",
			"architectural-decision",
			"reusable-abstraction",
		]);
		const { "reusable-abstraction": _, ...missing } = plan().sections;
		expect(PlanSchema.safeParse({ ...plan(), sections: missing }).success).toBe(false);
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

	it("rejects must sections that overrun, whatever the model said", () => {
		// 3 + 3 + 2 + 1 + 1 + 3 = 13, plus a must "unexpected-challenge" of 3: 16 of 13.
		const sections = { ...plan().sections, "unexpected-challenge": section("rounding", 3) };

		expect(review(plan({ sections }))).toEqual([
			{
				key: "must-minutes",
				rationale: `The must sections take 16 minutes, of at most ${MUST_MINUTES}.`,
			},
		]);
	});

	it("rejects a section of no minutes, or more than five", () => {
		const sections = {
			...plan().sections,
			"working-environment": section("team", 0),
			"reusable-abstraction": section("adapters", 6, "if-time"),
		};

		expect(review(plan({ sections })).map(({ key }) => key)).toEqual(["section-minutes"]);
	});

	it("rejects an order that does not open with the walkthrough, held as a must", () => {
		const [first, second, ...rest] = ORDER;
		if (first === undefined || second === undefined) throw new Error("ORDER has 8 sections");

		expect(review(plan({ order: [second, first, ...rest] })).map(({ key }) => key)).toEqual([
			"walkthrough-first",
		]);
		const sections = { ...plan().sections, "resume-walkthrough": section("refunds", 3, "if-time") };
		expect(review(plan({ sections })).map(({ key }) => key)).toEqual(["walkthrough-first"]);
	});

	it("rejects an order that skips or repeats a section", () => {
		const skipped = ORDER.slice(0, -1);

		expect(review(plan({ order: skipped })).map(({ key }) => key)).toEqual(["every-section-once"]);
		expect(review(plan({ order: [...skipped, "feedback"] })).map(({ key }) => key)).toEqual([
			"every-section-once",
		]);
	});
});
