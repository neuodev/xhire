/**
 * One pricing scenario, end to end: a job at the prices set for its stages, the margin each
 * keeps, what the company saves on it, and what the jobs we would run make in a month. The
 * simulator at /dev/pricing runs it on every change of its controls; the costs underneath
 * are the model's, unchanged.
 *
 *   simulate({ prices: [8, 60, 12, 220], applicants: 100,
 *              shares: { called: 0.4, assessed: 0.2, interviewed: 0.05 },
 *              callMinutes: 15, voice: { kind: "pipeline", pipeline: VOICE_MODELS,
 *              speech: "gpt-live-1" }, summarizer: "claude-haiku-5-5", interviewers: 1,
 *              goalShare: 0.25, usdToEgp: 53 })
 *   → job.revenue = 100 × 8 + 40 × 60 + 20 × 12 + 5 × 220 = 4,540 EGP, and the rest
 *   the same at usdToEgp: 60 → every cost × 60 / 53, so the margins fall at the same prices
 */

import { type Egp, egp } from "@xhire/common";

import {
	type CompanySavings,
	companySavings,
	type Funnel,
	type JobEconomics,
	jobEconomics,
} from "@/cost/calc";
import type { CallVoice } from "@/cost/interview";
import { funnelFor } from "@/cost/job";
import { jobsPostedPerMonth } from "@/cost/market";
import { employment, people, tasksFor } from "@/cost/savings";
import type { Scenario, VoicePicks } from "@/cost/scenario";

/**
 * The voice the calls run on, from the picks: the kind's own pick.
 *
 *   { kind: "pipeline", pipeline: VOICE_MODELS, … } → { kind: "pipeline", models: VOICE_MODELS }
 *   { kind: "speech", speech: "gpt-live-1", … }     → { kind: "speech", model: "gpt-live-1" }
 */
export function callVoiceOf(picks: VoicePicks): CallVoice {
	if (picks.kind === "pipeline") return { kind: "pipeline", models: picks.pipeline };
	return { kind: "speech", model: picks.speech };
}

/** What the model makes of a scenario. */
export type Outcome = {
	/** The stages this scenario's job goes through, with their line items. */
	funnel: Funnel;
	/** One job's stages, cost, revenue and profit. */
	job: JobEconomics;
	/** What the company's own people would cost for the same job. */
	savings: CompanySavings;
	/** What the company saves minus what it pays us. */
	netSaved: Egp;
	/** The jobs we run a month at the scenario's market share. */
	jobsPerMonth: number;
};

/**
 * The stages a scenario's job goes through: its shares, the call at its length, both calls on
 * its voice, the summaries on its model.
 */
export function funnelOf(scenario: Scenario): Funnel {
	return funnelFor({
		shares: scenario.shares,
		minutes: scenario.callMinutes,
		voice: callVoiceOf(scenario.voice),
		summarizer: scenario.summarizer,
	});
}

/** Prices one scenario's job, what the company saves on it and how many such jobs a month we run. */
export function simulate(scenario: Scenario): Outcome {
	/** 10,700 jobs posted a month at a share of 0.25 → 2,675 jobs. */
	const jobsPerMonth = jobsPostedPerMonth * scenario.goalShare;

	/** The job's stages, at the prices set and the rate: 8 EGP a candidate → 800 piastres. */
	const funnel = funnelOf(scenario);
	const job = jobEconomics({
		applicants: scenario.applicants,
		funnel,
		prices: scenario.prices.map((price) => egp(price).units),
		usdToEgp: scenario.usdToEgp,
	});

	/** What the company's people would spend on it, less what it pays us: 13,715 − 4,540 = 9,175 EGP. */
	const tasks = tasksFor({ shares: scenario.shares, callMinutes: scenario.callMinutes });
	const savings = companySavings({
		applicants: scenario.applicants,
		interviewers: scenario.interviewers,
		tasks,
		people,
		employment,
	});
	const netSaved = egp.of(savings.saved).minus(egp.of(job.revenue)).units;
	return { funnel, job, savings, netSaved, jobsPerMonth };
}
