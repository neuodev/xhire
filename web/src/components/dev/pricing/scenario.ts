/**
 * The simulator's state and every rule for changing it.
 *
 * The page holds one `Scenario` (defined in cost/simulate.ts): a gross margin per stage, the
 * applicants per job, the share of them who reach each later stage, how long the screening
 * call runs, the voice models both calls run on, the seniors per interview and our share of
 * the market. The components never edit a scenario by hand; they call the functions below,
 * so each rule (a stage never holds more candidates than the one before it, for one) is
 * written once, here. Every function returns a new scenario and leaves the one it was given
 * as it was.
 */

import { PRICE } from "@/components/landing/prices";
import { marginFor } from "@/cost/calc";
import { callMinutes } from "@/cost/call";
import { applicantsPerJob, funnel, shares } from "@/cost/job";
import { goalShare } from "@/cost/market";
import { interviewerCounts } from "@/cost/savings";
import type { Scenario } from "@/cost/simulate";
import { VOICE_MODELS, type VoiceModels } from "@/cost/voice";

/** How far the sliders go. */
export const LIMITS = {
	/** The highest gross margin, in percent. 100% would mean an infinite price. */
	mostMarginPercent: 90,
	fewestApplicants: 20,
	mostApplicants: 500,
	/** The applicants slider moves in tens. */
	applicantsStep: 10,
};

/**
 * The price per candidate each stage opens at, in EGP: what the landing charges today
 * (landing/prices.ts), keyed by the word for who reaches the stage (cost/job.ts).
 */
const STARTING_PRICES: Record<string, number> = {
	Screened: PRICE.applied,
	Called: PRICE.call,
	Assessed: PRICE.task,
	Interviewed: PRICE.interview,
};

/**
 * The scenario the page opens on: the model's own assumptions, each stage at the margin that
 * gives the landing's price, the agent's own voice models, the smallest applicant count and
 * one senior per interview.
 *
 *   the interview costs 80.41 EGP and the landing charges 220 EGP
 *   → marginFor gives 63%, and 80.41 ÷ (1 − 0.63) = 217.32, rounded up to 220 EGP
 */
export const START: Scenario = {
	grossMargins: funnel.map(({ stage, reached }) => {
		const priceEgp = STARTING_PRICES[reached];
		if (priceEgp === undefined) throw new Error(`${stage.name} has no starting price`);
		return marginFor({ stage, priceEgp });
	}),
	applicants: first(applicantsPerJob, "applicant count"),
	shares,
	callMinutes: callMinutes.usual,
	voice: VOICE_MODELS,
	interviewers: first(interviewerCounts, "interviewer count"),
	goalShare,
};

// --- Margins ---------------------------------------------------------------------------

/**
 * Every stage at `margin`: the preset buttons.
 *
 *   withAllMargins(scenario, 0.5).grossMargins → [0.5, 0.5, 0.5, 0.5]
 */
export function withAllMargins(scenario: Scenario, margin: number): Scenario {
	return { ...scenario, grossMargins: scenario.grossMargins.map(() => margin) };
}

/**
 * Whether every stage is at `margin`, so its preset button shows as pressed.
 *
 *   grossMargins [0.7, 0.7, 0.7, 0.7] → isAllAt(…, 0.7) is true, isAllAt(…, 0.5) false
 *   grossMargins [0.73, 0.6, 0.71, 0.56] → false for every preset
 */
export function isAllAt(scenario: Scenario, margin: number): boolean {
	return scenario.grossMargins.every((current) => current === margin);
}

/**
 * The stage at `index` (in funnel order) at `margin`; the others as they were.
 *
 *   withMargin({ grossMargins: [0.73, 0.6, 0.71, 0.56] }, 3, 0.7).grossMargins
 *   → [0.73, 0.6, 0.71, 0.7]
 */
export function withMargin(scenario: Scenario, index: number, margin: number): Scenario {
	return {
		...scenario,
		grossMargins: scenario.grossMargins.map((current, at) => (at === index ? margin : current)),
	};
}

// --- Settings nothing else depends on ---------------------------------------------------

/**
 * The applicants, the call's length, the seniors per interview or our market share.
 * Changing the applicants keeps the shares, so every later stage's count follows them:
 *
 *   100 applicants, 40 called (a share of 0.4) → 250 applicants: 100 called
 */
export function withSetting(
	scenario: Scenario,
	change: Partial<Pick<Scenario, "applicants" | "callMinutes" | "interviewers" | "goalShare">>,
): Scenario {
	return { ...scenario, ...change };
}

/**
 * One voice model swapped, the other two kept: both calls are then priced on it.
 *
 *   withVoiceModel(scenario, "llm", "claude-sonnet-5-5").voice
 *   → { stt: "speechmatics/enhanced", llm: "claude-sonnet-5-5", tts: "elevenlabs/eleven-v4-turbo" }
 */
export function withVoiceModel<S extends keyof VoiceModels>(
	scenario: Scenario,
	slot: S,
	model: VoiceModels[S],
): Scenario {
	return { ...scenario, voice: { ...scenario.voice, [slot]: model } };
}

// --- Candidates at each stage -----------------------------------------------------------

/**
 * The stages after screening whose candidates can be set, in funnel order. Every applicant
 * is screened, so screening has no count of its own; it is the stage before `called`.
 */
export const REACHED = ["called", "assessed", "interviewed"] as const;
export type Reached = (typeof REACHED)[number];

export type Counts = Record<Reached, number>;

/**
 * The expected candidates at each stage, as whole people.
 *
 *   100 applicants at { called: 0.4, assessed: 0.2, interviewed: 0.05 }
 *   → { called: 40, assessed: 20, interviewed: 5 }
 *   150 applicants at the same shares → { called: 60, assessed: 30, interviewed: 8 }
 *   (7.5 interviewed rounds to 8; the model itself still counts 7.5)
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

function first<T>(list: T[], what: string): T {
	const value = list.at(0);
	if (value === undefined) throw new Error(`the cost model lists no ${what}`);
	return value;
}
