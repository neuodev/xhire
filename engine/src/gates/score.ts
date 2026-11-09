import {
	type Fraction,
	type FractionQ,
	fraction,
	type PercentQ,
	type Points,
	type PointsQ,
	percent,
	points,
	type Stage,
	weightedSum,
} from "@xhire/common";
import type { StageScore } from "@xhire/db/schemas";

/**
 * A candidate's score at a gate: a weighted sum of the stages so far, leaning on the latest. Each stage's
 * own score is left alone (engine/src/scoring). Pure. See docs/job/gates.md.
 */

/** A gate, named for the stage it leads into. Analysis has none: there is nothing yet to rank by. */
export type Gate = Exclude<Stage, "analysis">;

/** What a gate reads of the score one stage saved. */
export type StageResult = Pick<StageScore, "score" | "confidence" | "flags">;

/** A candidate's saved results so far, by stage. */
export type ResultByStage = Partial<Record<Stage, StageResult>>;

/** How much one stage counts at a gate. */
type StageWeight = { stage: Stage; weight: PercentQ };

/** What each gate weighs: the stage just finished, and those before it. A gate's weights add up to 100%. */
const GATE_WEIGHTS: Record<
	Gate,
	{ latestStage: StageWeight; earlierStages: readonly StageWeight[] }
> = {
	screening: { latestStage: { stage: "analysis", weight: percent(1) }, earlierStages: [] },
	assessment: {
		latestStage: { stage: "screening", weight: percent(0.7) },
		earlierStages: [{ stage: "analysis", weight: percent(0.3) }],
	},
	technical: {
		latestStage: { stage: "assessment", weight: percent(0.6) },
		earlierStages: [
			{ stage: "analysis", weight: percent(0.15) },
			{ stage: "screening", weight: percent(0.25) },
		],
	},
};

/** One stage's result, ready for the math, with how much it counts at the gate. */
type WeightedResult = {
	weight: PercentQ;
	score: PointsQ;
	confidence: FractionQ;
};

/** Where a candidate stands at a gate. */
export type GateScore = {
	/** The weighted score of the stages so far. */
	score: Points;
	/** The weighted confidence of the stages so far. */
	confidence: Fraction;
	/** The latest stage's own score. */
	latestStageScore: Points;
};

/** One stage's saved result with its weight; null when the stage has no score. */
function readWeightedResult({
	stageWeight,
	resultByStage,
}: {
	stageWeight: StageWeight;
	resultByStage: ResultByStage;
}): WeightedResult | null {
	const result = resultByStage[stageWeight.stage];
	if (result === undefined || result.score === null) return null;
	return {
		weight: stageWeight.weight,
		score: points.of(result.score),
		confidence: fraction.of(result.confidence),
	};
}

/**
 * The candidate's score at the gate; null when a stage the gate weighs has no score:
 *   assessment gate, analysis 80 (confidence 0.8), screening 55 (confidence 1)
 *     → score 0.30 × 80 + 0.70 × 55 = 62.50, confidence 0.30 × 0.8 + 0.70 × 1 = 0.94, latest stage 55
 *   assessment gate, screening with no score → null
 */
export function scoreCandidateAtGate({
	gate,
	resultByStage,
}: {
	gate: Gate;
	resultByStage: ResultByStage;
}): GateScore | null {
	const weights = GATE_WEIGHTS[gate];

	/** The latest stage's result, then the earlier ones', dropping any with no score. */
	const latestStage = readWeightedResult({ stageWeight: weights.latestStage, resultByStage });
	if (latestStage === null) return null;
	const earlierStages = weights.earlierStages.flatMap((stageWeight) => {
		const result = readWeightedResult({ stageWeight, resultByStage });
		if (result === null) return [];
		return [result];
	});

	/** One dropped means the gate cannot be scored. */
	if (earlierStages.length < weights.earlierStages.length) return null;

	const allStages = [latestStage, ...earlierStages];
	return {
		score: weightedSum(points, allStages, (stage) => stage.score).units,
		confidence: weightedSum(fraction, allStages, (stage) => stage.confidence).units,
		latestStageScore: latestStage.score.units,
	};
}
