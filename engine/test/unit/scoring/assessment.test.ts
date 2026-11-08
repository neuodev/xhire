import { plainScore } from "@test/scores";
import type { AssessmentReport } from "@xhire/db/schemas";
import { describe, expect, it } from "vitest";
import { scoreAssessment as scoreReport } from "@/scoring/assessment";

/** The submission's score, in ordinary decimals. */
function scoreAssessment(report: AssessmentReport) {
	return plainScore(scoreReport(report));
}

/** A submission read, with these checks and answers. */
function buildReport(rubric: string[], answers: AssessmentReport["answers"]): AssessmentReport {
	return { skipped: null, rubric, summary: null, answers, prompt: null };
}

describe("scoreAssessment", () => {
	it("shares the checks' 50 points equally, however many there are", () => {
		const { parts } = scoreAssessment(
			buildReport(["Has a README", "Has tests", "Runs", "Deploys"], {
				"rubric-1": { met: 1 },
				"rubric-2": { "not-met": 1 },
				"rubric-3": { "partly-met": 1 },
				"rubric-4": { unclear: 1 },
			}),
		);

		expect(parts).toEqual([
			{ id: "rubric-1", weight: 12.5, value: 1 },
			{ id: "rubric-2", weight: 12.5, value: 0 },
			{ id: "rubric-3", weight: 12.5, value: 0.5 },
			{ id: "rubric-4", weight: 12.5, value: 0.5 },
		]);
	});

	it("weighs a whole submission to 100, at full confidence", () => {
		const { score, confidence } = scoreAssessment(
			buildReport(["Runs"], {
				"rubric-1": { met: 1 },
				architecture: { deliberate: 1 },
				testing: { thorough: 1 },
				security: { deliberate: 1 },
				"error-handling": { deliberate: 1 },
				structure: { deliberate: 1 },
				docs: { thorough: 1 },
				commits: { logical: 1 },
				"pull-requests": { focused: 1 },
				issues: { planned: 1 },
			}),
		);

		expect(score).toBe(100);
		expect(confidence).toBe(1);
	});

	it("does not hold pull requests it was not asked about against them", () => {
		const { score, confidence } = scoreAssessment(
			buildReport(["Runs"], { "rubric-1": { met: 1 }, issues: { vague: 1 } }),
		);

		expect(score).toBeCloseTo((100 * 50) / (50 + 2));
		expect(confidence).toBeCloseTo((50 + 2) / 100);
	});

	it("weighs an assessment with no checks on the rest alone", () => {
		const { score, confidence } = scoreAssessment(buildReport([], { testing: { thorough: 1 } }));

		expect(score).toBe(100);
		expect(confidence).toBeCloseTo(9 / 50);
	});

	it("has no score with nothing answered", () => {
		expect(scoreAssessment(buildReport(["Runs"], {}))).toEqual({
			score: null,
			confidence: 0,
			parts: [],
		});
	});
});
