import { describe, expect, it } from "vitest";

import {
	chooseNextStep,
	type Feedback,
	type NextStep,
	type PlanAnswer,
} from "@/interview/attempts";

/** The plan a test's answer holds; the step reads only that it is there. */
const PLAN = "the plan";

/** A rule the plan broke. */
const GENERIC = { key: "grounded", rationale: "The AI question is generic." };

/** What Sonnet was told after the first attempt broke that rule. */
const TOLD: Feedback<string> = { plan: PLAN, failed: [GENERIC] };

/** An answer whose plan breaks these rules; none for a plan to keep. */
function buildAnswer(failed: PlanAnswer<string>["failed"]): PlanAnswer<string> {
	const tokens = { inputTokens: 1, outputTokens: 1, cacheWriteTokens: 0, cacheReadTokens: 0 };
	return { plan: PLAN, failed, tokens };
}

describe("chooseNextStep", () => {
	it.each<[string, number, Feedback<string>, PlanAnswer<string> | null, NextStep<string>]>([
		[
			"attempt 1, a plan breaking no rule: keep it",
			1,
			null,
			buildAnswer([]),
			{ kind: "keep", plan: PLAN },
		],
		[
			"attempt 1, a plan breaking a rule: ask again, told that plan and that rule",
			1,
			null,
			buildAnswer([GENERIC]),
			{ kind: "ask-again", feedback: TOLD },
		],
		[
			"attempt 1, unanswered: ask again, with the same feedback",
			1,
			null,
			null,
			{ kind: "ask-again", feedback: null },
		],
		["attempt 2, unanswered: give up, no attempt left", 2, TOLD, null, { kind: "give-up" }],
		[
			"attempt 2, a plan breaking a rule again: give up",
			2,
			TOLD,
			buildAnswer([GENERIC]),
			{ kind: "give-up" },
		],
		[
			"attempt 2, a plan breaking no rule: keep it",
			2,
			TOLD,
			buildAnswer([]),
			{ kind: "keep", plan: PLAN },
		],
	])("%s", (_, attempt, feedback, answer, next) => {
		expect(chooseNextStep({ attempt, feedback, answer })).toEqual(next);
	});
});
