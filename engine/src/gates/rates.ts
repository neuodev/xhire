import { type Percent, percent, Q, type Stage } from "@xhire/common";

/**
 * How often candidates get through each stage: the show rate (of those invited, how many take it up)
 * and the pass rate (of those who take it, how many clear the next gate). A stage starts on the
 * defaults, guesses to tune on real jobs, and moves to the job's own numbers once it has enough of
 * them. See docs/job/gates.md.
 */

/** A stage with a gate after it: every stage but the last. */
export type StageWithNextGate = Exclude<Stage, "technical">;

/** What a stage has seen of one rate: how many succeeded, out of how many who had the chance. */
export type OutcomeCount = { succeeded: number; total: number };

/** What a job has seen so far, by stage. */
export type StageOutcomes = {
	showCountByStage: Record<Stage, OutcomeCount>;
	passCountByStage: Record<StageWithNextGate, OutcomeCount>;
};

/** The rates a round works with, by stage. */
export type StageRates = {
	showRateByStage: Record<Stage, Percent>;
	passRateByStage: Record<StageWithNextGate, Percent>;
};

/** Rates for a job with no outcomes yet. Analysis invites nobody, so everyone released takes it up. */
export const DEFAULT_RATES: StageRates = {
	showRateByStage: {
		analysis: percent(1).units,
		screening: percent(0.7).units,
		assessment: percent(0.5).units,
		technical: percent(0.8).units,
	},
	passRateByStage: {
		analysis: percent(0.55).units,
		screening: percent(0.5).units,
		assessment: percent(0.6).units,
	},
};

/** How many outcomes a stage needs, in candidates, before the job's own rate replaces the default. */
export const MIN_OUTCOMES_FOR_OWN_RATE = 10;

/** The lowest show rate used, so invitations never pass twice the seats: 5 / 0.50 = 10. */
export const MIN_SHOW_RATE = percent(0.5).units;

/**
 * The job's own rate once it has enough outcomes, to the nearest percent, and the default until then:
 *   6 of 9, default 70%    → 70%
 *   6 of 10, default 70%   → 60%
 *   2 of 11, default 70%   → 18%
 */
function readOwnRateOrDefault({
	outcomes,
	defaultRate,
}: {
	outcomes: OutcomeCount;
	defaultRate: Percent;
}): Percent {
	if (outcomes.total < MIN_OUTCOMES_FOR_OWN_RATE) return defaultRate;
	return percent.ratio({ part: outcomes.succeeded, whole: outcomes.total, rounding: "nearest" })
		.units;
}

/**
 * A stage's show rate, never below MIN_SHOW_RATE:
 *   screening, 2 of 10 showed up  → 20%, used as 50%
 *   screening, 8 of 10 showed up  → 80%
 */
function readShowRate(outcomes: StageOutcomes, stage: Stage): Percent {
	const rate = readOwnRateOrDefault({
		outcomes: outcomes.showCountByStage[stage],
		defaultRate: DEFAULT_RATES.showRateByStage[stage],
	});
	return Q.max(percent.of(MIN_SHOW_RATE), percent.of(rate)).units;
}

/** A stage's pass rate: screening, 3 of 10 passed → 30%. A job's own rate may be as low as 0. */
function readPassRate(outcomes: StageOutcomes, stage: StageWithNextGate): Percent {
	return readOwnRateOrDefault({
		outcomes: outcomes.passCountByStage[stage],
		defaultRate: DEFAULT_RATES.passRateByStage[stage],
	});
}

/** The rates a job works with now, from what it has seen. */
export function readStageRates(outcomes: StageOutcomes): StageRates {
	return {
		showRateByStage: {
			analysis: readShowRate(outcomes, "analysis"),
			screening: readShowRate(outcomes, "screening"),
			assessment: readShowRate(outcomes, "assessment"),
			technical: readShowRate(outcomes, "technical"),
		},
		passRateByStage: {
			analysis: readPassRate(outcomes, "analysis"),
			screening: readPassRate(outcomes, "screening"),
			assessment: readPassRate(outcomes, "assessment"),
		},
	};
}
