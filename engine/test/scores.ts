import { fraction, points } from "@xhire/common";

import type { RubricScore } from "@/scoring/rubric";

/** A score with its whole numbers as ordinary decimals, to read in a test: 8,750 → 87.5. */
export function plainScore<Score extends RubricScore>(scored: Score) {
	return {
		...scored,
		score: scored.score === null ? null : points.fromUnits(scored.score).toNumber(),
		confidence: fraction.fromUnits(scored.confidence).toNumber(),
		parts: scored.parts.map((part) => ({
			id: part.id,
			weight: points.fromUnits(part.weight).toNumber(),
			value: fraction.fromUnits(part.value).toNumber(),
		})),
	};
}
