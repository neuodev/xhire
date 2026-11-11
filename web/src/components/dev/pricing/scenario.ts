/**
 * The simulator's state and every rule for changing it.
 *
 * The page holds one `Scenario` (defined in cost/simulate.ts): a price per candidate per stage,
 * the applicants per job, how many of them reach each later stage, how long the screening
 * call runs, the voice models both calls run on, the Claude writing the summaries, the seniors
 * per interview, our share of the market, and two EGP per USD: today's, every cost is converted
 * at, and a higher one the margin presets price against. The components never edit a scenario
 * by hand; they call the functions below, so each rule (a stage never holds more candidates than
 * the one before it, for one) is written once, here. Every function returns a new scenario and
 * leaves the one it was given as it was.
 */

import { type EgpQ, egp, VOICE_MODELS, type VoiceModels } from "@xhire/common";

import { PRICE } from "@/components/landing/prices";
import { priceStage } from "@/cost/calc";
import { callMinutes } from "@/cost/call";
import { funnel, shareByStage, usualApplicants } from "@/cost/job";
import { goalShare } from "@/cost/market";
import { currency, SPEECH_MODELS, type SpeechModel } from "@/cost/rates";
import { interviewerCounts } from "@/cost/savings";
import type { Scenario, VoicePicks } from "@/cost/scenario";
import { buildScenarioFunnel } from "@/cost/simulate";
import { usualSummarizer } from "@/cost/summary";

/** The lowest and highest number each field takes. */
export const LIMITS = {
	price: {
		/** The lowest price per candidate, in pounds: a stage given away. */
		fewest: 0,
	},
	candidates: {
		/** The fewest candidates a stage holds, the applicants included; none has a most of its own. */
		fewest: 1,
	},
	rate: {
		/** The lowest EGP per USD to assume, well under any rate since the 2024 float. */
		fewest: 40,
		/** The highest EGP per USD to assume: room for a devaluation of half again on 54. */
		most: 80,
	},
	share: {
		/** Our smallest share of the market, in percent: at 0 we run no jobs at all. */
		fewest: 1,
		/** Our largest share of the market, in percent: every job posted. */
		most: 100,
	},
	minutes: {
		/** The shortest screening call, in minutes; it has no longest. */
		fewest: 1,
	},
};

/**
 * The price per candidate each stage opens at: what the landing charges today
 * (landing/prices.ts), keyed by the word for who reaches the stage (cost/job.ts).
 */
const STARTING_PRICE_BY_REACHED: Record<string, EgpQ> = {
	Analyzed: PRICE.applied,
	Called: PRICE.call,
	Assessed: PRICE.task,
	Interviewed: PRICE.interview,
};

/**
 * The scenario the page opens on: the model's own assumptions, each stage at the landing's
 * price, in whole pounds, costs at today's exchange rate and the presets priced against ours
 * (rates.ts, `currency`), the agent's own pipeline (the first speech-to-speech model waiting on
 * its tab), the usual applicants (cost/job.ts) and one senior per interview. Moving a rate or the
 * voice later keeps the prices, so the margins move.
 *
 *   the landing charges 22,000 piastres for an interview → 220
 */
export const START: Scenario = {
	prices: funnel.map(({ stage, reached }) => {
		const price = STARTING_PRICE_BY_REACHED[reached];
		if (price === undefined) throw new Error(`${stage.name} has no starting price`);
		return price.toNumber();
	}),
	applicants: usualApplicants,
	/** The model's expected shares of the usual applicants, as whole people: 100 × 0.4 → 40. */
	countByStage: mapStages((stage) =>
		Math.max(LIMITS.candidates.fewest, Math.round(usualApplicants * shareByStage[stage])),
	),
	minutes: callMinutes.usual,
	voice: {
		kind: "pipeline",
		pipeline: VOICE_MODELS,
		speech: takeFirst(SPEECH_MODELS, "speech model"),
	},
	summarizer: usualSummarizer,
	interviewers: takeFirst(interviewerCounts, "interviewer count"),
	share: goalShare,
	rate: { cost: currency.rate.toNumber(), price: currency.pricing.toNumber() },
};

// --- Prices ----------------------------------------------------------------------------

/**
 * Prices each stage, in whole pounds, at `margin` on the scenario's costs as they stand (its
 * voice and call length), each dollar of them at the rate prices are set against, not today's,
 * rounded up as the stage rounds its price (calc.ts, priceCost). At today's rate the margin kept
 * is then above `margin`:
 *
 *   the interview costing $1.49, at 0.5, against 60, in steps of 5
 *   → 1.49 × 60 = 89.40 EGP → 89.40 / 0.5 = 178.80 → 180;
 *   costing 1.49 × 54 = 80.46 EGP today, it keeps (180 − 80.46) / 180 = 55%
 */
function priceStagesAt(scenario: Scenario, margin: number): number[] {
	return buildScenarioFunnel(scenario).map(({ stage }) => {
		const price = priceStage({ stage, margin, rate: scenario.rate.price });
		return egp.of(price).toNumber();
	});
}

/**
 * Sets every stage's price at `margin`: the preset buttons.
 *
 *   setAllMargins(scenario, 0.5).prices → [5, 40, 8, 185]
 */
export function setAllMargins(scenario: Scenario, margin: number): Scenario {
	return { ...scenario, prices: priceStagesAt(scenario, margin) };
}

/**
 * Whether every stage is priced at `margin`, so its preset button shows as pressed: until a
 * price, a cost or the rate changes after it was picked.
 *
 *   prices [5, 40, 8, 185], all at 50% → isAllAt(…, 0.5) is true, isAllAt(…, 0.7) false
 *   prices [20, 60, 35, 220]           → false for every preset
 */
export function isAllAt(scenario: Scenario, margin: number): boolean {
	const atMargin = priceStagesAt(scenario, margin);
	return scenario.prices.every((price, index) => price === atMargin.at(index));
}

/**
 * Sets the stage at `index` (in funnel order) at `price` pounds a candidate; the others as they
 * were.
 *
 *   setPrice({ prices: [20, 60, 35, 220] }, 3, 250).prices → [20, 60, 35, 250]
 */
export function setPrice(scenario: Scenario, index: number, price: number): Scenario {
	return {
		...scenario,
		prices: scenario.prices.map((current, at) => (at === index ? price : current)),
	};
}

// --- Settings nothing else depends on ---------------------------------------------------

/**
 * Changes the call's length, the model writing the summaries, the seniors per interview or our
 * market share.
 */
export function changeSetting(
	scenario: Scenario,
	change: Partial<Pick<Scenario, "minutes" | "summarizer" | "interviewers" | "share">>,
): Scenario {
	return { ...scenario, ...change };
}

/**
 * Sets today's exchange rate, the one costs are at. The prices stay as they are, so every margin
 * moves with its cost; the rate prices are set against is raised to it where it would fall under.
 *
 *   { cost: 54, price: 60 }: 58 → { cost: 58, price: 60 }
 *                            65 → { cost: 65, price: 65 }
 *   the interview's $1.49 at 54 → 80.46 EGP, at 58 → 86.42 EGP; still at 220 EGP,
 *   its margin falls from (220 − 80.46) / 220 = 63% to (220 − 86.42) / 220 = 61%
 */
export function setCostRate(scenario: Scenario, cost: number): Scenario {
	const price = Math.max(scenario.rate.price, cost);
	return { ...scenario, rate: { cost, price } };
}

/**
 * Sets the exchange rate the margin presets price against, never under today's; costs and the
 * prices set stay as they are, so it moves only what a preset prices at.
 *
 *   { cost: 54, price: 60 }: 65 → { cost: 54, price: 65 }
 *                            50 → { cost: 54, price: 54 }
 */
export function setPriceRate(scenario: Scenario, price: number): Scenario {
	return {
		...scenario,
		rate: { cost: scenario.rate.cost, price: Math.max(scenario.rate.cost, price) },
	};
}

/**
 * Sets the pipeline's models given, the rest kept: both calls are then priced on them, on the
 * pipeline.
 *
 *   setPipeline(scenario, { llm: "claude-sonnet-5-5" }).voice.pipeline
 *   → { stt: unchanged, llm: "claude-sonnet-5-5", tts: unchanged }
 */
export function setPipeline(scenario: Scenario, change: Partial<VoiceModels>): Scenario {
	const pipeline = { ...scenario.voice.pipeline, ...change };
	return { ...scenario, voice: { ...scenario.voice, kind: "pipeline", pipeline } };
}

/**
 * Sets both calls on one speech-to-speech model; the pipeline's picks kept for going back to it.
 *
 *   setSpeech(scenario, "gpt-live-1").voice → { kind: "speech", speech: "gpt-live-1", pipeline: unchanged }
 */
export function setSpeech(scenario: Scenario, speech: SpeechModel): Scenario {
	return { ...scenario, voice: { ...scenario.voice, kind: "speech", speech } };
}

/**
 * Sets which kind runs both calls, each kind on its own last pick: the tabs.
 *
 *   setVoiceKind(scenario, "speech").voice.kind → "speech", on voice.speech
 */
export function setVoiceKind(scenario: Scenario, kind: VoicePicks["kind"]): Scenario {
	return { ...scenario, voice: { ...scenario.voice, kind } };
}

// --- Candidates at each stage -----------------------------------------------------------

/**
 * The stages after analysis whose candidates can be set, in funnel order. Every applicant
 * is analyzed, so analysis has no count of its own; it is the stage before `called`.
 */
export const REACHED = ["called", "assessed", "interviewed"] as const;
/** One of those stages: "called", "assessed" or "interviewed". */
export type Reached = (typeof REACHED)[number];

/** A number for each of those stages: a count of candidates. */
export type Counts = Record<Reached, number>;

/**
 * Reads the most candidates each stage can take: everyone who reached the stage before it, or
 * every applicant for the first.
 *
 *   100 applicants, 40 called, 20 assessed → { called: 100, assessed: 40, interviewed: 20 }
 */
export function readMostCandidates(scenario: Scenario): Counts {
	return mapStages((stage) => {
		const before = findStageBefore(stage);
		if (!before) return scenario.applicants;
		return scenario.countByStage[before];
	});
}

/**
 * Finds the reached stage just before `stage`, or null for the first one (whose candidates come
 * from the applicants).
 *
 *   findStageBefore("assessed") → "called"
 *   findStageBefore("called")   → null
 */
export function findStageBefore(stage: Reached): Reached | null {
	const index = REACHED.indexOf(stage);
	// `.at(-1)` would wrap round to the last stage, so the first one is checked first.
	if (index === 0) return null;
	return REACHED.at(index - 1) ?? null;
}

/**
 * Sets `count` candidates at `stage`, kept between 1 and the stage before it's. The stages before
 * it stay as they were; a stage after it that would now hold more is brought down to it, so no
 * stage ever holds more than the one before it. Raising one never raises the ones after it.
 *
 *   100 applicants, { called: 40, assessed: 20, interviewed: 5 }
 *   setCount(…, "called", 10)   → { called: 10, assessed: 10, interviewed: 5 }
 *   setCount(…, "assessed", 30) → { called: 40, assessed: 30, interviewed: 5 }
 *   setCount(…, "assessed", 90) → { called: 40, assessed: 40, interviewed: 5 }
 *   setCount(…, "called", 0)    → { called: 1, assessed: 1, interviewed: 1 }
 */
export function setCount(scenario: Scenario, stage: Reached, count: number): Scenario {
	const most = readMostCandidates(scenario)[stage];
	const set = Math.min(most, Math.max(LIMITS.candidates.fewest, count));
	const target = REACHED.indexOf(stage);
	const countByStage = mapStages((each) => {
		const current = scenario.countByStage[each];
		const order = REACHED.indexOf(each);
		if (order < target) return current;
		if (order === target) return set;
		return Math.min(current, set);
	});
	return { ...scenario, countByStage };
}

/**
 * Sets `applicants` applicants, at least one; every stage keeps its count, brought down to them
 * only where it would hold more.
 *
 *   { called: 40, assessed: 20, interviewed: 5 }: 250 applicants → as they were
 *                                                 30 applicants  → { called: 30, assessed: 20, interviewed: 5 }
 *                                                 10 applicants  → { called: 10, assessed: 10, interviewed: 5 }
 */
export function setApplicants(scenario: Scenario, applicants: number): Scenario {
	const set = Math.max(LIMITS.candidates.fewest, applicants);
	const capped = { ...scenario, applicants: set };
	return setCount(capped, "called", Math.min(scenario.countByStage.called, set));
}

// --- Helpers ----------------------------------------------------------------------------

/** Maps every reached stage, in order, to a value: a count or a share. */
function mapStages(compute: (stage: Reached) => number): Counts {
	return {
		called: compute("called"),
		assessed: compute("assessed"),
		interviewed: compute("interviewed"),
	};
}

/**
 * Takes a list's first value, which the page opens on; `what` names it in the error when the model
 * lists none.
 *
 *   takeFirst([1, 2], "interviewer count") → 1
 */
function takeFirst<T>(list: readonly T[], what: string): T {
	const value = list.at(0);
	if (value === undefined) throw new Error(`the cost model lists no ${what}`);
	return value;
}
