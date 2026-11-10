/**
 * The simulator's state and every rule for changing it.
 *
 * The page holds one `Scenario` (defined in cost/simulate.ts): a price per candidate per stage,
 * the applicants per job, the share of them who reach each later stage, how long the screening
 * call runs, the voice models both calls run on, the Claude writing the summaries, the seniors per interview, our share of the
 * market and the EGP per USD every cost is converted at. The components never edit a scenario
 * by hand; they call the functions below, so each rule (a stage never holds more candidates than
 * the one before it, for one) is written once, here. Every function returns a new scenario and
 * leaves the one it was given as it was.
 */

import { type EgpQ, egp, VOICE_MODELS, type VoiceModels } from "@xhire/common";

import { PRICE } from "@/components/landing/prices";
import { stagePrice } from "@/cost/calc";
import { callMinutes } from "@/cost/call";
import { funnel, shares, usualApplicants } from "@/cost/job";
import { goalShare } from "@/cost/market";
import { currency, SPEECH_MODELS, type SpeechModel } from "@/cost/rates";
import { interviewerCounts } from "@/cost/savings";
import type { Scenario, VoicePicks } from "@/cost/scenario";
import { funnelOf } from "@/cost/simulate";
import { usualSummarizer } from "@/cost/summary";

/** The lowest and highest number each field takes. */
export const LIMITS = {
	/** The lowest price per candidate, in pounds: a stage given away. */
	fewestPrice: 0,
	/** The fewest applicants per job. */
	fewestApplicants: 20,
	/** The most applicants per job. */
	mostApplicants: 500,
	/** The lowest EGP per USD to assume, well under any rate since the 2024 float. */
	fewestEgpPerUsd: 40,
	/** The highest EGP per USD to assume: room for a devaluation of half again on 53. */
	mostEgpPerUsd: 80,
	/** Our smallest share of the market, in percent: at 0 we run no jobs at all. */
	fewestSharePercent: 1,
	/** Our largest share of the market, in percent: every job posted. */
	mostSharePercent: 100,
	/** The shortest screening call, in minutes; it has no longest. */
	fewestCallMinutes: 1,
};

/**
 * The price per candidate each stage opens at: what the landing charges today
 * (landing/prices.ts), keyed by the word for who reaches the stage (cost/job.ts).
 */
const STARTING_PRICES: Record<string, EgpQ> = {
	Analyzed: PRICE.applied,
	Called: PRICE.call,
	Assessed: PRICE.task,
	Interviewed: PRICE.interview,
};

/**
 * The scenario the page opens on: the model's own assumptions, each stage at the landing's
 * price, in whole pounds, today's exchange rate, the agent's own pipeline (the first
 * speech-to-speech model waiting on its tab), the usual applicants (cost/job.ts) and one senior
 * per interview. Moving the rate or the voice later keeps the prices, so the margins move.
 *
 *   the landing charges 22,000 piastres for an interview → 220
 */
export const START: Scenario = {
	prices: funnel.map(({ stage, reached }) => {
		const price = STARTING_PRICES[reached];
		if (price === undefined) throw new Error(`${stage.name} has no starting price`);
		return price.toNumber();
	}),
	applicants: usualApplicants,
	shares,
	callMinutes: callMinutes.usual,
	voice: { kind: "pipeline", pipeline: VOICE_MODELS, speech: first(SPEECH_MODELS, "speech model") },
	summarizer: usualSummarizer,
	interviewers: first(interviewerCounts, "interviewer count"),
	goalShare,
	usdToEgp: currency.usdToEgp.toNumber(),
};

// --- Prices ----------------------------------------------------------------------------

/**
 * Each stage's price, in whole pounds, at `margin` on the scenario's costs as they stand (its
 * voice, call length and rate), rounded up as the stage rounds its price (calc.ts, priceAtMargin).
 *
 *   the interview costing 80.41 EGP, at 0.5, in steps of 5 → 80.41 / 0.5 = 160.82 → 165
 */
function pricesAt(scenario: Scenario, margin: number): number[] {
	return funnelOf(scenario).map(({ stage }) => {
		const price = stagePrice({ stage, grossMargin: margin, usdToEgp: scenario.usdToEgp });
		return egp.of(price).toNumber();
	});
}

/**
 * Every stage priced at `margin`: the preset buttons.
 *
 *   withAllMargins(scenario, 0.5).prices → [5, 40, 8, 185]
 */
export function withAllMargins(scenario: Scenario, margin: number): Scenario {
	return { ...scenario, prices: pricesAt(scenario, margin) };
}

/**
 * Whether every stage is priced at `margin`, so its preset button shows as pressed: until a
 * price, a cost or the rate changes after it was picked.
 *
 *   prices [5, 40, 8, 185], all at 50% → isAllAt(…, 0.5) is true, isAllAt(…, 0.7) false
 *   prices [8, 60, 12, 220]            → false for every preset
 */
export function isAllAt(scenario: Scenario, margin: number): boolean {
	const atMargin = pricesAt(scenario, margin);
	return scenario.prices.every((price, index) => price === atMargin.at(index));
}

/**
 * The stage at `index` (in funnel order) at `price` pounds a candidate; the others as they were.
 *
 *   withPrice({ prices: [8, 60, 12, 220] }, 3, 250).prices → [8, 60, 12, 250]
 */
export function withPrice(scenario: Scenario, index: number, price: number): Scenario {
	return {
		...scenario,
		prices: scenario.prices.map((current, at) => (at === index ? price : current)),
	};
}

// --- Settings nothing else depends on ---------------------------------------------------

/**
 * The applicants, the call's length, the model writing the summaries, the seniors per interview,
 * our market share or the exchange rate. Changing the applicants keeps the shares, so every later stage's count
 * follows them; changing the rate keeps the prices, so every margin moves with its cost:
 *
 *   100 applicants, 40 called (a share of 0.4) → 250 applicants: 100 called
 *   53 → 60 EGP a dollar: the interview's 80.41 EGP → 80.41 × 60 / 53 = 91.03 EGP,
 *   still at 220 EGP → (220 − 91.03) / 220 = 59% margin, down from 63%
 */
export function withSetting(
	scenario: Scenario,
	change: Partial<
		Pick<
			Scenario,
			"applicants" | "callMinutes" | "summarizer" | "interviewers" | "goalShare" | "usdToEgp"
		>
	>,
): Scenario {
	return { ...scenario, ...change };
}

/**
 * The pipeline's models given swapped in, the rest kept: both calls are then priced on them, on
 * the pipeline.
 *
 *   withPipeline(scenario, { llm: "claude-sonnet-5-5" }).voice.pipeline
 *   → { stt: unchanged, llm: "claude-sonnet-5-5", tts: unchanged }
 */
export function withPipeline(scenario: Scenario, change: Partial<VoiceModels>): Scenario {
	const pipeline = { ...scenario.voice.pipeline, ...change };
	return { ...scenario, voice: { ...scenario.voice, kind: "pipeline", pipeline } };
}

/**
 * Both calls on one speech-to-speech model; the pipeline's picks kept for going back to it.
 *
 *   withSpeech(scenario, "gpt-live-1").voice → { kind: "speech", speech: "gpt-live-1", pipeline: unchanged }
 */
export function withSpeech(scenario: Scenario, speech: SpeechModel): Scenario {
	return { ...scenario, voice: { ...scenario.voice, kind: "speech", speech } };
}

/**
 * Which kind runs both calls, each kind on its own last pick: the tabs.
 *
 *   withVoiceKind(scenario, "speech").voice.kind → "speech", on voice.speech
 */
export function withVoiceKind(scenario: Scenario, kind: VoicePicks["kind"]): Scenario {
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

/** A number for each of those stages: a count of candidates, or a share of the applicants. */
export type Counts = Record<Reached, number>;

/**
 * The expected candidates at each stage, as whole people.
 *
 *   100 applicants at { called: 0.4, assessed: 0.2, interviewed: 0.05 }
 *   → { called: 40, assessed: 20, interviewed: 5 }
 *   150 applicants at the same shares → { called: 60, assessed: 30, interviewed: 8 }
 *   (7.5 interviewed rounds to 8, as the model counts it too)
 */
export function countsOf(scenario: Scenario): Counts {
	return byStage((stage) => Math.round(scenario.applicants * scenario.shares[stage]));
}

/**
 * The most candidates each stage can take: everyone who reached the stage before it, or
 * every applicant for the first.
 *
 *   100 applicants, 40 called, 20 assessed → { called: 100, assessed: 40, interviewed: 20 }
 */
export function mostOf(scenario: Scenario): Counts {
	const counts = countsOf(scenario);
	return byStage((stage) => {
		const before = stageBefore(stage);
		if (!before) return scenario.applicants;
		return counts[before];
	});
}

/**
 * The reached stage just before `stage`, or null for the first one (whose candidates come
 * from the applicants).
 *
 *   stageBefore("assessed") → "called"
 *   stageBefore("called")   → null
 */
export function stageBefore(stage: Reached): Reached | null {
	const index = REACHED.indexOf(stage);
	// `.at(-1)` would wrap round to the last stage, so the first one is checked first.
	if (index === 0) return null;
	return REACHED.at(index - 1) ?? null;
}

/**
 * `count` candidates at `stage`. The stages before it stay as they were; a stage after it
 * that would now hold more is brought down to it. Counts are kept as shares of the
 * applicants, so they scale when the applicants change.
 *
 *   100 applicants, { called: 40, assessed: 20, interviewed: 5 }
 *   withCount(…, "called", 10)   → { called: 10, assessed: 10, interviewed: 5 }
 *   withCount(…, "called", 0)    → { called: 0, assessed: 0, interviewed: 0 }
 *   withCount(…, "assessed", 30) → { called: 40, assessed: 30, interviewed: 5 }
 *                                  (raising one never raises the ones after it)
 */
export function withCount(scenario: Scenario, stage: Reached, count: number): Scenario {
	const share = count / scenario.applicants;
	const target = REACHED.indexOf(stage);
	const next = byStage((each) => {
		const current = scenario.shares[each];
		const order = REACHED.indexOf(each);
		if (order < target) return current;
		if (order === target) return share;
		return Math.min(current, share);
	});
	return { ...scenario, shares: next };
}

// --- Helpers ----------------------------------------------------------------------------

/** A value for every reached stage, in order: a count or a share. */
function byStage(valueFor: (stage: Reached) => number): Counts {
	return {
		called: valueFor("called"),
		assessed: valueFor("assessed"),
		interviewed: valueFor("interviewed"),
	};
}

/**
 * A list's first value, which the page opens on; `what` names it in the error when the model
 * lists none.
 *
 *   first([1, 2], "interviewer count") → 1
 */
function first<T>(list: readonly T[], what: string): T {
	const value = list.at(0);
	if (value === undefined) throw new Error(`the cost model lists no ${what}`);
	return value;
}
