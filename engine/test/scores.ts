import { fraction, points } from "@xhire/common";

import type { RubricScore } from "@/scoring/rubric";

/** A score with its whole numbers as ordinary decimals, to read in a test: 8,750 → 87.5. */
export function plainScore<Score extends RubricScore>(scored: Score) {
	return {
		...scored,
		score: scored.score === null ? null : points.of(scored.score).toNumber(),
		confidence: fraction.of(scored.confidence).toNumber(),
		parts: scored.parts.map((part) => ({
			id: part.id,
			weight: points.of(part.weight).toNumber(),
			value: fraction.of(part.value).toNumber(),
		})),
	};
}
