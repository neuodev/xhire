import { fraction, points } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { scoreCandidateAtGate } from "@/gates/score";

/** A stage's saved result with this score, in points. */
function result(score: number | null, confidence = 1) {
	return {
		score: score === null ? null : points(score).units,
		confidence: fraction(confidence).units,
		flags: [],
	};
}

describe("scoreCandidateAtGate", () => {
	it("takes the analysis score alone at the screening gate", () => {
		expect(
			scoreCandidateAtGate({ gate: "screening", resultByStage: { analysis: result(72, 0.6) } }),
		).toEqual({ score: 7_200, confidence: 6_000, latestStageScore: 7_200 });
	});

	it("weighs analysis and screening at the assessment gate", () => {
		const gateScore = scoreCandidateAtGate({
			gate: "assessment",
			resultByStage: { analysis: result(80, 0.8), screening: result(55, 1) },
		});

		expect(gateScore).toEqual({ score: 6_250, confidence: 9_400, latestStageScore: 5_500 });
	});

	it("leans on the assessment at the technical gate", () => {
		const gateScore = scoreCandidateAtGate({
			gate: "technical",
			resultByStage: { analysis: result(40), screening: result(60), assessment: result(90) },
		});

		expect(gateScore).toEqual({ score: 7_500, confidence: 10_000, latestStageScore: 9_000 });
	});

	it("cannot score a gate with no result for the latest stage", () => {
		expect(
			scoreCandidateAtGate({ gate: "assessment", resultByStage: { analysis: result(80) } }),
		).toBeNull();
	});

	it("cannot score a gate with no result for an earlier stage", () => {
		expect(
			scoreCandidateAtGate({ gate: "assessment", resultByStage: { screening: result(80) } }),
		).toBeNull();
	});

	it("cannot score a gate when a stage has a result but no score", () => {
		expect(
			scoreCandidateAtGate({
				gate: "assessment",
				resultByStage: { analysis: result(null, 0), screening: result(80) },
			}),
		).toBeNull();
	});
});
