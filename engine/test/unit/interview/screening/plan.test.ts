import { buildCallIds, countedId } from "@test/ids";
import { plan, question } from "@test/interview/fixtures";
import { ApplicationIdSchema, InterviewIdSchema } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { outputFormat } from "@/clients/anthropic";
import { FIXED_MUST_MINUTES, FIXED_SECTIONS, FIXED_TOPICS } from "@/interview/screening/fixed";
import {
	callPlan,
	callSections,
	MUST_MINUTES,
	PLAN_MUST_MINUTES,
	PLANNED_SECTIONS,
	PlanSchema,
	planKey,
	review,
} from "@/interview/screening/plan";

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
			"mustMinutes",
			"sections",
			"checks",
		]);
	});

	it("has Sonnet share the must minutes out before it writes a question, and no longer check them itself", () => {
		const json = JSON.stringify(outputFormat(PlanSchema).schema);

		expect(json).toContain("will take, together at most 6");
		// Text, not a number per section, which takes the schema past the grammar Claude compiles.
		expect(json).toContain('"mustMinutes":{"type":"string"');
		expect(Object.keys(plan().checks)).not.toContain("timed");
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

	it("makes Sonnet write at least one question a section, and one follow-up and thing to listen for a question", () => {
		const { schema } = outputFormat(PlanSchema);
		const json = JSON.stringify(schema);

		// Constraints on decoding, not words in a description, so Sonnet cannot write an empty
		// list: the three sections' questions, a question's follow-ups, and what to listen for.
		expect(json.split('"minItems":1').length - 1).toBe(5);
		expect(json).not.toContain("{minItems");

		const empty = { ...plan().sections, "technical-skills": { questions: [] } };
		expect(PlanSchema.safeParse({ ...plan(), sections: empty }).success).toBe(false);
		const [refunds] = plan().sections["resume-walkthrough"].questions;
		if (refunds === undefined) throw new Error("the fixture asks about refunds");
		const bare = { "resume-walkthrough": { questions: [{ ...refunds, followUps: [] }] } };
		expect(
			PlanSchema.safeParse({ ...plan(), sections: { ...plan().sections, ...bare } }).success,
		).toBe(false);
	});

	it("leaves Sonnet what our fixed sections leave of the call's must minutes: 13 − 7 = 6", () => {
		expect(FIXED_MUST_MINUTES).toBe(7);
		expect(PLAN_MUST_MINUTES).toBe(MUST_MINUTES - FIXED_MUST_MINUTES);
	});
});

describe("planKey", () => {
	it("keeps the plan under the application and the interview", () => {
		const applicationId = ApplicationIdSchema.parse("0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90");
		const interviewId = InterviewIdSchema.parse("7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c");

		expect(planKey(applicationId, interviewId)).toBe(
			`interviews/${applicationId}/${interviewId}/plan.json`,
		);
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

	it("rejects a plan that asks what our fixed sections ask, as the model says", () => {
		const checks = {
			...plan().checks,
			leavesOurs: {
				rationale: "The AI question's follow-up asks how they take feedback on their prompts.",
				isSatisfied: false,
			},
		};

		expect(review(plan({ checks }))).toEqual([
			{
				key: "leavesOurs",
				rationale: "The AI question's follow-up asks how they take feedback on their prompts.",
			},
		]);
		const { schema } = outputFormat(PlanSchema);
		for (const topic of FIXED_TOPICS) expect(JSON.stringify(schema)).toContain(topic);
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
	it("gives each section and question its position, each named by `id`, with all it is asked by", () => {
		const sections = callSections(callPlan(plan()), buildCallIds());

		expect(sections.map(({ name, position }) => [name, position])).toEqual([
			["resume-walkthrough", 0],
			["technical-skills", 1],
			["ai-in-daily-work", 2],
			["culture-fit", 3],
			["past-situations", 4],
		]);
		expect(sections.at(1)).toEqual({
			id: countedId(2),
			name: "technical-skills",
			position: 1,
			questions: [
				{
					id: countedId(3),
					position: 0,
					question: "How did you approach ledger at Paymob?",
					followUps: ["Why that way?", "What would you change?"],
					listenFor: ["Concrete numbers and her own part in it."],
					priority: "must",
					minutes: 2,
					code: null,
					truth: null,
				},
				{
					id: countedId(4),
					position: 1,
					question: "How did you approach currency rounding at Paymob?",
					followUps: ["Why that way?", "What would you change?"],
					listenFor: ["Concrete numbers and her own part in it."],
					priority: "if-time",
					minutes: 3,
					code: null,
					truth: null,
				},
			],
		});
		const ids = sections.flatMap(({ id, questions }) => [
			id,
			...questions.map((asked) => asked.id),
		]);
		expect(new Set(ids).size).toBe(ids.length);
	});
});
