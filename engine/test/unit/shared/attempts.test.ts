import { describe, expect, it } from "vitest";

import { revision } from "@/interview/shared";
import {
	buildConversation,
	chooseNextStep,
	type Feedback,
	type NextStep,
	type Reviewed,
} from "@/shared/attempts";

/** The answer a test's review holds; the step reads only that it is there. */
const ANSWER = "the plan";

/** A rule the answer broke. */
const GENERIC = { key: "grounded", rationale: "The AI question is generic." };

/** What Claude was told after the first attempt broke that rule. */
const TOLD: Feedback<string> = { answer: ANSWER, failed: [GENERIC] };

/** A review of the answer, breaking these rules; none for one to keep. */
function buildReviewed(failed: Reviewed<string>["failed"]): Reviewed<string> {
	const tokens = { inputTokens: 1, outputTokens: 1, cacheWriteTokens: 0, cacheReadTokens: 0 };
	return { answer: ANSWER, failed, tokens };
}

describe("chooseNextStep", () => {
	it.each<[string, number, Feedback<string>, Reviewed<string> | null, NextStep<string>]>([
		[
			"attempt 1, an answer breaking no rule: keep it",
			1,
			null,
			buildReviewed([]),
			{ kind: "keep", answer: ANSWER },
		],
		[
			"attempt 1, an answer breaking a rule: ask again, told that answer and that rule",
			1,
			null,
			buildReviewed([GENERIC]),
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
			"attempt 2, an answer breaking a rule again: give up",
			2,
			TOLD,
			buildReviewed([GENERIC]),
			{ kind: "give-up" },
		],
		[
			"attempt 2, an answer breaking no rule: keep it",
			2,
			TOLD,
			buildReviewed([]),
			{ kind: "keep", answer: ANSWER },
		],
	])("%s", (_, attempt, feedback, reviewed, next) => {
		expect(chooseNextStep({ attempt, feedback, reviewed })).toEqual(next);
	});
});

describe("buildConversation", () => {
	it("sends the sources alone the first time, cached", () => {
		expect(buildConversation({ message: "sources", feedback: null, revision })).toEqual([
			{
				role: "user",
				content: [{ type: "text", text: "sources", cache_control: { type: "ephemeral" } }],
			},
		]);
	});

	it("goes on with the last answer as Claude's own, then the rules it broke", () => {
		const [, last, rules] = buildConversation({ message: "sources", feedback: TOLD, revision });

		expect(last).toEqual({ role: "assistant", content: JSON.stringify(ANSWER) });
		expect(rules).toEqual({ role: "user", content: revision.render({ failed: [GENERIC] }) });
	});
});
