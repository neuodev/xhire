/**
 * What a job costs on the landing's pricing section: how many candidates reach each stage,
 * what each of them costs, and the rules that keep the counts possible.
 *
 * A job's candidates go through four stages, in this order, each paid for per candidate:
 *
 *   applied → call → task → interview
 *
 * Each stage holds at most the candidates who got through the one before it: 100 apply and
 * are analysed, 40 of them get the screening interview, 20 of those take the assessment, 5 of
 * those get the technical interview. Those 5 are the company's final list, ranked: no stage
 * after the interview narrows it further.
 */

import { count, type Egp, type EgpQ, egp, PRICE_BY_STAGE, Q } from "@xhire/common";

/**
 * The stages in order, the last one the final list. Everything below follows this list, so
 * adding a stage means adding it here and filling in each record keyed by it.
 */
export const STAGES = ["applied", "call", "task", "interview"] as const;
/** One of the stages: "call". */
export type Stage = (typeof STAGES)[number];

/** The stage whose candidates are the final list: the technical interview. */
export const FINAL: Stage = "interview";

/** How many candidates reach each stage: { applied: 100, call: 40, … }. */
export type Counts = Record<Stage, number>;

/**
 * The price per candidate at each stage: the prices we charge
 * (PRICE_BY_STAGE in @xhire/common), which the pricing simulator at /dev/pricing opens on too.
 * At 54 EGP a dollar, candidate analysis keeps an 88% gross margin and the assessment 99%, the
 * screening and technical interviews less (61% and 53%) to keep the two calls within reach
 * (costs as the simulator had them on 2026-11-12). Change them in
 * PRICE_BY_STAGE, and the charges, the landing and the simulator all follow.
 */
export const PRICE: Record<Stage, EgpQ> = {
	applied: PRICE_BY_STAGE.analysis,
	call: PRICE_BY_STAGE.screening,
	task: PRICE_BY_STAGE.assessment,
	interview: PRICE_BY_STAGE.technical,
};

/**
 * Where the sliders start: the job the cost model and the pricing simulator assume
 * (cost/job.ts, `usualApplicants` and `shareByStage`), so the landing quotes the price the
 * simulator shows: 100 applicants, two fifths called, a fifth assessed, 5% interviewed. Its price
 * is 6,200 EGP (totalPrice).
 */
export const START: Counts = { applied: 100, call: 40, task: 20, interview: 5 };

/** The most applicants the sliders reach. */
export const MOST_APPLICANTS = 500;

/**
 * Each stage's fixed bounds, before the stage ahead of it narrows them: the fewest
 * candidates it can hold, and the most whatever came before.
 */
const BOUNDS: Record<Stage, { min: number; cap: number }> = {
	applied: { min: 20, cap: MOST_APPLICANTS },
	call: { min: 1, cap: MOST_APPLICANTS },
	task: { min: 1, cap: MOST_APPLICANTS },
	interview: { min: 1, cap: MOST_APPLICANTS },
};

/** The fewest and the most candidates a stage's controls allow. */
type Limit = { min: number; max: number };

/**
 * What each stage's slider and stepper allow: at most the count of the stage before it, and
 * never past its cap. The applicants have no stage before them.
 *
 *   limits({ applied: 100, call: 40, task: 20, interview: 5 })
 *   → applied   { min: 20, max: 500 }
 *     call      { min: 1,  max: 100 }   everyone who applied
 *     task      { min: 1,  max: 40 }    everyone who was called
 *     interview { min: 1,  max: 20 }    everyone assessed
 */
export function limits(counts: Counts): Record<Stage, Limit> {
	return recordOf((stage) => {
		/** Its own bounds, capped by the count of the stage before (none for the first). */
		const { min, cap } = BOUNDS[stage];
		const before = stageBefore(stage);
		const max = before ? Math.min(cap, counts[before]) : cap;
		return { min, max };
	});
}

/**
 * The counts after one of them changed: every stage cut down to fit the ones before it, so a
 * drop carries all the way down. A stage can hold no more than any stage up to it, nor any
 * of their caps, so its settled count is the smallest of those.
 *
 *   settle({ applied: 100, call: 8, task: 20, interview: 5 })
 *   → { applied: 100, call: 8, task: 8, interview: 5 }
 *     (task: the smallest of 100, 8 and 20 is 8)
 *
 * Raising a stage never raises the ones after it:
 *
 *   settle({ applied: 100, call: 90, task: 20, interview: 5 })
 *   → unchanged
 */
export function settle(counts: Counts): Counts {
	return recordOf((stage) => {
		/** The smallest count, or cap, from the first stage up to this one: 100, 8, 20 → 8. */
		const upToStage = STAGES.slice(0, STAGES.indexOf(stage) + 1);
		return Math.min(...upToStage.map((each) => Math.min(counts[each], BOUNDS[each].cap)));
	});
}

/**
 * What a stage's candidates cost, in piastres: how many times its price.
 *
 *   countStagePrice({ stage: "call", candidates: 40 }) = 40 × 60 EGP = 2,400 EGP (240,000 piastres)
 */
export function countStagePrice({ stage, candidates }: { stage: Stage; candidates: number }): Egp {
	return PRICE[stage].times(count(candidates)).units;
}

/**
 * The price of a job, in piastres: each stage's candidates times its price, added up.
 *
 *   totalPrice({ applied: 100, call: 40, task: 20, interview: 5 })
 *   = 100 × 20 + 40 × 60 + 20 × 35 + 5 × 220
 *   = 2,000 + 2,400 + 700 + 1,100
 *   = 6,200 EGP (620,000 piastres)
 */
export function totalPrice(counts: Counts): Egp {
	const stages = STAGES.map((stage) =>
		egp.of(countStagePrice({ stage, candidates: counts[stage] })),
	);
	return Q.sum(egp.zero, ...stages).units;
}

/** Western digits in both languages, as everywhere in the product (VOICE.md). */
export const amount = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

/**
 * An amount as the page shows it, in whole pounds: only here does it stop being piastres.
 *
 *   formatPounds(22_000)  → "220"
 *   formatPounds(620_000) → "6,200"
 */
export function formatPounds(price: Egp): string {
	return amount.format(egp.of(price).toNumber());
}

/**
 * The stage just before `stage`, or null for the first one.
 *
 *   stageBefore("task")    → "call"
 *   stageBefore("applied") → null
 */
export function stageBefore(stage: Stage): Stage | null {
	const index = STAGES.indexOf(stage);
	// `.at(-1)` would wrap round to the last stage, so the first one is checked first.
	if (index === 0) return null;
	return STAGES.at(index - 1) ?? null;
}

/** A record with a value for every stage, in order. */
function recordOf<T>(valueFor: (stage: Stage) => T): Record<Stage, T> {
	return {
		applied: valueFor("applied"),
		call: valueFor("call"),
		task: valueFor("task"),
		interview: valueFor("interview"),
	};
}
