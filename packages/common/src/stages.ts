/**
 * The hiring stages a company pays for, and what each costs per candidate: the one price list
 * the engine charges with and the landing page shows. Every candidate goes through them in
 * this order, each stage holding at most the candidates who got through the one before:
 *
 *   candidate-analysis → screening-interview → assessment → technical-interview
 */

/** The paid stages, in order. */
export const STAGES = [
	"candidate-analysis",
	"screening-interview",
	"assessment",
	"technical-interview",
] as const;

export type Stage = (typeof STAGES)[number];

/**
 * Piastres in one Egyptian pound. Money is kept in whole piastres, never fractions of a pound,
 * so sums never drift the way floating-point pounds would (0.1 + 0.2 ≠ 0.3).
 */
export const PIASTRES_PER_EGP = 100;

/**
 * The price per candidate at each stage, in piastres. A charge copies its stage's price when
 * it is made, so changing one here leaves past charges as they were.
 *
 *   candidate-analysis     8 EGP =    800 piastres
 *   screening-interview   60 EGP =  6,000 piastres
 *   assessment            12 EGP =  1,200 piastres
 *   technical-interview  220 EGP = 22,000 piastres
 */
export const STAGE_PRICES: Record<Stage, number> = {
	"candidate-analysis": 8 * PIASTRES_PER_EGP,
	"screening-interview": 60 * PIASTRES_PER_EGP,
	assessment: 12 * PIASTRES_PER_EGP,
	"technical-interview": 220 * PIASTRES_PER_EGP,
};

/**
 * Each stage's price per candidate, as a line a model reads, e.g. in a budget tool's description:
 *   "candidate-analysis 8 EGP, screening-interview 60 EGP, assessment 12 EGP,
 *    technical-interview 220 EGP"
 */
export function stagePriceList(): string {
	return STAGES.map((stage) => `${stage} ${toEgp(STAGE_PRICES[stage])} EGP`).join(", ");
}

/** The most candidates one stage may be capped at: past any real job, so a slip is caught. */
export const MAX_CAP = 10_000;

/** A job's budget: the most candidates each stage takes; null for no cap. */
export type StageCaps = Record<Stage, number | null>;

/**
 * The caps after a change that names only some stages: a cap sent replaces the saved one, null
 * lifting it; a stage left out keeps its own.
 *
 *   saved { assessment: 15, others null }, sent { "candidate-analysis": 100 }
 *   → { "candidate-analysis": 100, assessment: 15, others null }
 *   saved { assessment: 15, others null }, sent { assessment: null }
 *   → every stage null
 */
export function mergeCaps(saved: StageCaps, sent: Partial<StageCaps>): StageCaps {
	const after = (stage: Stage) => {
		const cap = sent[stage];
		if (cap === undefined) return saved[stage];
		return cap;
	};
	return {
		"candidate-analysis": after("candidate-analysis"),
		"screening-interview": after("screening-interview"),
		assessment: after("assessment"),
		"technical-interview": after("technical-interview"),
	};
}

/**
 * Piastres as pounds, for showing:
 *   toEgp(800)   → 8
 *   toEgp(1250)  → 12.5
 *   toEgp(-800)  → -8
 */
export function toEgp(piastres: number): number {
	return piastres / PIASTRES_PER_EGP;
}

/**
 * Pounds as piastres, rounded to the nearest piastre, for an amount typed in pounds:
 *   toPiastres(500)     → 50,000
 *   toPiastres(12.5)    → 1,250
 *   toPiastres(0.125)   → 13 (no fraction of a piastre)
 */
export function toPiastres(egp: number): number {
	return Math.round(egp * PIASTRES_PER_EGP);
}
