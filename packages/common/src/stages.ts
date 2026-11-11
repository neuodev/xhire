import { type EgpQ, egp } from "@/measures";

/**
 * The hiring stages a company pays for, and what each costs per candidate: the one price list
 * the engine charges with and the landing page shows. Every candidate goes through them in
 * this order, each stage holding at most the candidates who got through the one before:
 *
 *   analysis → screening → assessment → technical
 */

/** The stages an application goes through, in order, each one paid for. */
export const STAGES = ["analysis", "screening", "assessment", "technical"] as const;

export type Stage = (typeof STAGES)[number];

/**
 * The price per candidate at each stage, with the math on it, as these are always calculated with. A
 * charge copies its stage's price when it is made, so changing one here leaves past charges as they were.
 */
export const PRICE_BY_STAGE: Record<Stage, EgpQ> = {
	analysis: egp(20),
	screening: egp(60),
	assessment: egp(35),
	technical: egp(220),
};

/**
 * Each stage's price per candidate, as a line a model reads, e.g. in a budget tool's description:
 *   "analysis 20 EGP, screening 60 EGP, assessment 35 EGP, technical 220 EGP"
 */
export function stagePriceList(): string {
	return STAGES.map((stage) => `${stage} ${PRICE_BY_STAGE[stage].toString()} EGP`).join(", ");
}

/** The most candidates one stage may be capped at: past any real job, so a slip is caught. */
export const MAX_CAP = 10_000;

/** A job's budget: the most candidates each stage takes; null for no cap. */
export type StageCaps = Record<Stage, number | null>;

/**
 * The caps after a change that names only some stages: a cap sent replaces the saved one, null
 * lifting it; a stage left out keeps its own.
 *
 *   saved { assessment: 15, others null }, sent { analysis: 100 }
 *   → { analysis: 100, assessment: 15, others null }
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
		analysis: after("analysis"),
		screening: after("screening"),
		assessment: after("assessment"),
		technical: after("technical"),
	};
}
