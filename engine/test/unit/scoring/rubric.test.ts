import { plainScore } from "@test/scores";
import { describe, expect, it } from "vitest";
import type { Answers } from "@/clients/clef";
import { SAYS_NOTHING, scoreRubric as scoreQuestions } from "@/scoring/rubric";

/** The rubric's score, in ordinary decimals. */
function scoreRubric(input: Parameters<typeof scoreQuestions>[0]) {
	return plainScore(scoreQuestions(input));
}

/** A question weighing 10, with an option for each of its worths. */
const QUESTION = {
	id: "testing",
	weight: 10,
	worthByOption: { none: 0, partial: 0.6, thorough: 1, unclear: SAYS_NOTHING },
};

describe("scoreRubric", () => {
	it("averages a question across its answers, leaving out a set that does not hold it", () => {
		const sets: Answers[] = [
			{ testing: { none: 1 } },
			{ testing: { thorough: 0.5, partial: 0.5 } },
			{ docs: { none: 1 } },
		];
		const scored = scoreRubric({ questions: [QUESTION], read: () => sets });

		expect(scored.parts).toEqual([{ id: "testing", weight: 10, value: expect.closeTo(0.4) }]);
		expect(scored.score).toBeCloseTo(40);
	});

	it("takes an option that says nothing as halfway", () => {
		const scored = scoreRubric({
			questions: [QUESTION],
			read: () => [{ testing: { unclear: 1 } }],
		});

		expect(scored.parts).toEqual([{ id: "testing", weight: 10, value: 0.5 }]);
	});

	it("lowers the confidence, not the score, for a question with no answer", () => {
		const scored = scoreRubric({
			questions: [QUESTION, { ...QUESTION, id: "docs", weight: 30 }],
			read: () => [{ testing: { thorough: 1 } }],
		});

		expect(scored.score).toBe(100);
		expect(scored.confidence).toBeCloseTo(10 / 40);
	});

	it("has no score, and no confidence, with nothing answered", () => {
		expect(scoreRubric({ questions: [QUESTION], read: () => [] })).toEqual({
			score: null,
			confidence: 0,
			parts: [],
		});
	});
});
