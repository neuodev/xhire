// The simulator's state and every rule for changing it.
//
// The page holds one `Scenario` (defined in cost/simulate.ts): a gross margin per stage, the
// applicants per job, the share of them who reach each later stage, the screening call, the
// seniors per interview and our share of the market. The components never edit a scenario
// by hand; they call the functions below, so each rule (a stage never holds more candidates
// than the one before it, for one) is written once, here. Every function returns a new
// scenario and leaves the one it was given as it was.

import { PRICE } from "@/components/landing/prices";
import { marginFor } from "@/cost/calc";
import { applicantsPerJob, type Call, call, funnel, shares } from "@/cost/job";
import { goalShare } from "@/cost/market";
import { interviewerCounts } from "@/cost/savings";
import type { Scenario } from "@/cost/simulate";

// How far the sliders go.
export const LIMITS = {
	// The highest gross margin, in percent. 100% would mean an infinite price.
	mostMarginPercent: 90,
	fewestApplicants: 20,
	mostApplicants: 500,
	// The applicants slider moves in tens.
	applicantsStep: 10,
};

// The price per candidate each stage opens at, in EGP, by the word for who reaches it: what
// the landing charges today (landing/prices.ts), and the screening call we are trying out.
const STARTING_PRICES: Record<string, number> = {
	Screened: PRICE.applied,
	Called: 60,
	Assessed: PRICE.task,
	Interviewed: PRICE.interview,
};

// The scenario the page opens on: the model's own assumptions, every stage at the margin
// that gives its starting price, the smallest applicant count and one senior per interview.
export const START: Scenario = {
	grossMargins: funnel.map(({ stage, reached }) => {
		const priceEgp = STARTING_PRICES[reached];
		if (priceEgp === undefined) throw new Error(`${stage.name} has no starting price`);
		return marginFor({ stage, priceEgp });
	}),
	applicants: first(applicantsPerJob, "applicant count"),
	shares,
	call,
	interviewers: first(interviewerCounts, "interviewer count"),
	goalShare,
};

// --- Margins ---------------------------------------------------------------------------

// Every stage at `margin`: the preset buttons.
export function withAllMargins(scenario: Scenario, margin: number): Scenario {
	return { ...scenario, grossMargins: scenario.grossMargins.map(() => margin) };
}

// Whether every stage is at `margin`, so its preset button shows as pressed.
export function isAllAt(scenario: Scenario, margin: number): boolean {
	return scenario.grossMargins.every((current) => current === margin);
}

// The stage at `index` (in funnel order) at `margin`; the others as they were.
export function withMargin(scenario: Scenario, index: number, margin: number): Scenario {
	return {
		...scenario,
		grossMargins: scenario.grossMargins.map((current, at) => (at === index ? margin : current)),
	};
}

// --- Settings nothing else depends on ---------------------------------------------------

// The applicants, the seniors per interview or our market share. Changing the applicants
// keeps the shares, so every later stage's count grows or shrinks with them.
export function withSetting(
	scenario: Scenario,
	change: Partial<Pick<Scenario, "applicants" | "interviewers" | "goalShare">>,
): Scenario {
	return { ...scenario, ...change };
}

// --- The screening call -----------------------------------------------------------------

// The call turned on or off, or set to a new length. Only those who pass the call are
// assessed, so turning it on calls at least everyone already assessed.
export function withCall(scenario: Scenario, next: Call): Scenario {
	const { called, assessed } = scenario.shares;
	return {
		...scenario,
		call: next,
		shares: { ...scenario.shares, called: Math.max(called, assessed) },
	};
}

// --- Candidates at each stage -----------------------------------------------------------

// The stages after screening whose candidates can be set, in funnel order. Every applicant
// is screened, so screening has no count of its own.
export type Reached = "called" | "assessed" | "interviewed";

export type Counts = Record<Reached, number>;

// The expected candidates at each stage, as whole people.
export function countsOf(scenario: Scenario): Counts {
	const at = (share: number) => Math.round(scenario.applicants * share);
	return {
		called: at(scenario.shares.called),
		assessed: at(scenario.shares.assessed),
		interviewed: at(scenario.shares.interviewed),
	};
}

// The most candidates each stage can take: everyone who reached the stage before it.
// Without a screening call, the assessed come straight from the applicants.
export function mostOf(scenario: Scenario): Counts {
	const counts = countsOf(scenario);
	return {
		called: scenario.applicants,
		assessed: scenario.call.on ? counts.called : scenario.applicants,
		interviewed: counts.assessed,
	};
}

// `count` candidates at `stage`. A later stage that would now hold more than this one is
// brought down to it. Counts are kept as shares of the applicants, so they scale when the
// applicants change.
export function withCount(scenario: Scenario, stage: Reached, count: number): Scenario {
	const share = count / scenario.applicants;
	const { called, assessed, interviewed } = scenario.shares;

	if (stage === "called") {
		const next = {
			called: share,
			assessed: Math.min(assessed, share),
			interviewed: Math.min(interviewed, share),
		};
		return { ...scenario, shares: next };
	}
	if (stage === "assessed") {
		const next = { called, assessed: share, interviewed: Math.min(interviewed, share) };
		return { ...scenario, shares: next };
	}
	return { ...scenario, shares: { called, assessed, interviewed: share } };
}

// --- Helpers ----------------------------------------------------------------------------

function first<T>(list: T[], what: string): T {
	const value = list.at(0);
	if (value === undefined) throw new Error(`the cost model lists no ${what}`);
	return value;
}
