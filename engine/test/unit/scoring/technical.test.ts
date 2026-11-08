import { plainScore } from "@test/scores";
import { describe, expect, it } from "vitest";
import type { Answers } from "@/clients/clef";
import { scoreTechnical } from "@/scoring/technical";

/** The answers' score, as ordinary decimals to read: 7,400 points → 74. */
function readScore(answers: Answers) {
	return plainScore(scoreTechnical(answers));
}

/** The review's answers, in the rubric's order: 0.8, 0.5, 1, 0.5 as their best option's likelihood. */
const REVIEW = {
	understanding: { accurate: 0.8, wrong: 0.2 },
	deliberateness: { deliberate: 0.5, surface: 0.5 },
	responsibility: { owns: 1 },
	change: { pinpoints: 0.5, lost: 0.5 },
};

/** The coding question's answers, in the rubric's order: 1, 0.7, 1, 0.5, 0.5. */
const CODING = {
	correctness: { correct: 1 },
	efficiency: { better: 1 },
	complexity: { accurate: 1 },
	explanation: { procedural: 1 },
	"edge-cases": { prompted: 1 },
};

describe("scoreTechnical", () => {
	it("weighs both halves, 50 each, with every section reached", () => {
		const score = readScore({ ...REVIEW, ...CODING });

		/**
		 * The review: 20 × 0.8 + 15 × 0.5 + 10 × 1 + 5 × 0.5 = 36. The coding question:
		 * 10 × 1 + 15 × 0.7 + 10 × 1 + 10 × 0.5 + 5 × 0.5 = 38. 36 + 38 = 74, of 100.
		 */
		expect(score.score).toBeCloseTo(74);
		expect(score.confidence).toBe(1);
	});

	it("lowers the confidence, not the score, for a half never reached", () => {
		const score = readScore({
			understanding: REVIEW.understanding,
			deliberateness: REVIEW.deliberateness,
		});

		/** 20 × 0.8 + 15 × 0.5 = 23.5, of the 35 asked: 100 × 23.5 / 35 ≈ 67.1. */
		expect(score.score).toBeCloseTo((100 * 23.5) / 35);
		expect(score.confidence).toBe(0.35);
	});

	it("gives each half 50 of the 100", () => {
		const review = readScore(REVIEW);
		const coding = readScore(CODING);

		expect(review.confidence).toBe(0.5);
		expect(coding.confidence).toBe(0.5);
	});

	it("climbs efficiency in four steps, from nothing that works to the reference's complexity", () => {
		const scores = ["none", "naive", "better", "optimal"].map(
			(option) => readScore({ efficiency: { [option]: 1 } }).score,
		);

		expect(scores).toEqual([0, 30, 70, 100]);
	});

	it("counts an answer of unclear as neither for them nor against them", () => {
		expect(readScore({ understanding: { unclear: 1 } }).score).toBe(50);
	});

	it("weighs nothing for each answer against its truth, or for independence", () => {
		const score = readScore({
			understanding: { accurate: 1 },
			"question-1": { contradicts: 1 },
			independence: { led: 1 },
		});

		expect(score.score).toBe(100);
		expect(score.parts.map((part) => part.id)).toEqual(["understanding"]);
	});

	it("has no score with nothing answered", () => {
		expect(readScore({})).toEqual({ score: null, confidence: 0, parts: [] });
	});
});
