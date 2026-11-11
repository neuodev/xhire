/**
 * One pricing scenario, end to end: a job at the prices set for its stages, the margin each
 * keeps, what the company saves on it, and what the jobs we would run make in a month. The
 * simulator at /dev/pricing runs it on every change of its controls; the costs underneath
 * are the model's, unchanged.
 *
 *   simulate({ prices: [20, 60, 35, 220], applicants: 100,
 *              countByStage: { called: 40, assessed: 20, interviewed: 5 },
 *              minutes: 15, voice: { kind: "pipeline", pipeline: VOICE_MODELS,
 *              speech: "gpt-live-1" }, summarizer: "claude-haiku-5-5", interviewers: 1,
 *              share: 0.25, rate: { cost: 54, price: 60 } })
 *   → job.revenue = 100 × 20 + 40 × 60 + 20 × 35 + 5 × 220 = 6,200 EGP, and the rest
 *   the same at rate.cost 60 → every cost × 60 / 54, so the margins fall at the same prices;
 *   rate.price moves only what the margin presets price at (pricing/scenario.ts)
 */

import { type Egp, egp } from "@xhire/common";

import {
	type CompanySavings,
	estimateSavings,
	type Funnel,
	type JobEconomics,
	tallyJob,
} from "@/cost/calc";
import type { CallVoice } from "@/cost/interview";
import { buildFunnel, type Shares } from "@/cost/job";
import { jobsPostedPerMonth } from "@/cost/market";
import { employment, listTasks, salaryByRole } from "@/cost/savings";
import type { Scenario, VoicePicks } from "@/cost/scenario";

/**
 * Reads the voice the calls run on from the picks: the kind's own pick.
 *
 *   { kind: "pipeline", pipeline: VOICE_MODELS, … } → { kind: "pipeline", models: VOICE_MODELS }
 *   { kind: "speech", speech: "gpt-live-1", … }     → { kind: "speech", model: "gpt-live-1" }
 */
export function readCallVoice(picks: VoicePicks): CallVoice {
	if (picks.kind === "pipeline") return { kind: "pipeline", models: picks.pipeline };
	return { kind: "speech", model: picks.speech };
}

/** What the model makes of a scenario. */
export type Outcome = {
	/** The stages this scenario's job goes through, with their line items. */
	funnel: Funnel;
	/** One job's stages, cost, revenue and profit, its costs at today's rate (`rate.cost`). */
	job: JobEconomics;
	/**
	 * The same job at the same prices, its costs at the rate prices are set against (`rate.price`):
	 * the worst case, should the pound fall that far. 1,700 EGP of cost at 54 → 1,700 × 60 / 54 =
	 * 1,889 EGP at 60.
	 */
	worst: JobEconomics;
	/** What the company's own people would cost for the same job. */
	savings: CompanySavings;
	/** The company's net saving: what it saves minus what it pays us. */
	net: Egp;
	/** The jobs we run a month at the scenario's market share. */
	jobs: number;
};

/**
 * Computes the share of the applicants who reach each stage, as the cost model takes it, from the
 * counts set:
 *   100 applicants, { called: 40, assessed: 20, interviewed: 5 } → { called: 0.4, assessed: 0.2, interviewed: 0.05 }
 */
export function computeShareByStage(scenario: Scenario): Shares {
	return {
		called: scenario.countByStage.called / scenario.applicants,
		assessed: scenario.countByStage.assessed / scenario.applicants,
		interviewed: scenario.countByStage.interviewed / scenario.applicants,
	};
}

/**
 * Builds the stages a scenario's job goes through: its candidates at each, the call at its length,
 * both calls on its voice, the summaries on its model.
 */
export function buildScenarioFunnel(scenario: Scenario): Funnel {
	return buildFunnel({
		shareByStage: computeShareByStage(scenario),
		minutes: scenario.minutes,
		voice: readCallVoice(scenario.voice),
		summarizer: scenario.summarizer,
	});
}

/** Prices one scenario's job, what the company saves on it and how many such jobs a month we run. */
export function simulate(scenario: Scenario): Outcome {
	/** 10,700 jobs posted a month at a share of 0.25 → 2,675 jobs. */
	const jobs = jobsPostedPerMonth * scenario.share;

	/**
	 * The job's stages, at the prices set, costed at today's rate: 20 EGP a candidate → 2,000
	 * piastres; $1 of cost at 54 → 54 EGP.
	 */
	const funnel = buildScenarioFunnel(scenario);
	const prices = scenario.prices.map((price) => egp(price).units);
	const job = tallyJob({
		applicants: scenario.applicants,
		funnel,
		prices,
		rate: scenario.rate.cost,
	});

	/** The same job should the dollar reach the rate prices are set against: $1 → 60 EGP. */
	const worst = tallyJob({
		applicants: scenario.applicants,
		funnel,
		prices,
		rate: scenario.rate.price,
	});

	/** What the company's people would spend on it, less what it pays us: 15,454 − 6,200 = 9,254 EGP. */
	const tasks = listTasks({
		shareByStage: computeShareByStage(scenario),
		minutes: scenario.minutes,
	});
	const savings = estimateSavings({
		applicants: scenario.applicants,
		interviewers: scenario.interviewers,
		tasks,
		salaryByRole,
		employment,
	});
	const net = egp.of(savings.saved).minus(egp.of(job.revenue)).units;
	return { funnel, job, worst, savings, net, jobs };
}
