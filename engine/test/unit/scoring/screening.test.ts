import { plainScore } from "@test/scores";
import { describe, expect, it } from "vitest";
import type { Answers } from "@/clients/clef";
import { scoreScreening as scoreAnswers } from "@/scoring/screening";

/** The interview's score, in ordinary decimals. */
function scoreScreening(answers: Answers) {
	return plainScore(scoreAnswers(answers));
}

/** What each thing the call tests came to, in the rubric's order, as its best option's likelihood. */
const COMPLETE = {
	experience: { concrete: 0.8, vague: 0.2 },
	ownership: { own: 0.7, "team-only": 0.3 },
	"technical-depth": { deep: 0.6, surface: 0.4 },
	"ai-judgement": { critical: 0.9, none: 0.1 },
	collaboration: { specific: 1 },
	"problem-solving": { reasoned: 0.5, vague: 0.5 },
	"stands-behind-cv": { "stands-behind": 0.75, contradicted: 0.25 },
};

describe("scoreScreening", () => {
	it("weighs the seven things the call tests, with every section reached", () => {
		const score = scoreScreening(COMPLETE);

		/** 15 × 0.8 + 10 × 0.7 + 20 × 0.6 + 10 × 0.9 + 10 × 1 + 15 × 0.5 + 20 × 0.75 = 72.5, of 100. */
		expect(score.score).toBeCloseTo(72.5);
		expect(score.confidence).toBe(1);
	});

	it("lowers the confidence, not the score, for a section never reached", () => {
		const score = scoreScreening({
			experience: COMPLETE.experience,
			ownership: COMPLETE.ownership,
			"technical-depth": COMPLETE["technical-depth"],
			"stands-behind-cv": COMPLETE["stands-behind-cv"],
		});

		/** 15 × 0.8 + 10 × 0.7 + 20 × 0.6 + 20 × 0.75 = 46, of the 65 asked. */
		expect(score.score).toBeCloseTo((100 * 46) / 65);
		expect(score.confidence).toBe(0.65);
	});

	it("takes a contradicted CV down, by its weight", () => {
		const backed = scoreScreening({ ...COMPLETE, "stands-behind-cv": { "stands-behind": 1 } });
		const contradicted = scoreScreening({ ...COMPLETE, "stands-behind-cv": { contradicted: 1 } });

		/** The difference is the whole of its weight: 20 of 100. */
		expect((backed.score ?? 0) - (contradicted.score ?? 0)).toBeCloseTo(20);
	});

	it("counts an answer of unclear as neither for them nor against them", () => {
		const score = scoreScreening({ experience: { unclear: 1 } });

		expect(score.score).toBe(50);
	});

	it("gives the middle option half, and the worst nothing", () => {
		const score = scoreScreening({
			experience: { general: 1 },
			ownership: { "team-only": 1 },
		});

		/** 15 × 0.5 + 10 × 0 = 7.5, of the 25 asked. */
		expect(score.score).toBeCloseTo(30);
	});

	it("weighs nothing for how directly a question was answered", () => {
		const score = scoreScreening({
			experience: { concrete: 1 },
			"question-1": { dodged: 1 },
		});

		expect(score.score).toBe(100);
		expect(score.parts.map((part) => part.id)).toEqual(["experience"]);
	});

	it("has no score with nothing answered", () => {
		expect(scoreScreening({})).toEqual({ score: null, confidence: 0, parts: [] });
	});
});
