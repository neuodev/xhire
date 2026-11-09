/**
 * One pricing scenario, end to end: a job priced at the gross margins chosen for its stages,
 * what the company saves on it, and what the jobs we would run make in a month. The
 * simulator at /dev/pricing runs it on every change of its controls; the costs underneath
 * are the model's, unchanged.
 *
 *   simulate({ grossMargins: [0.73, 0.65, 0.71, 0.63], applicants: 100,
 *              shares: { called: 0.4, assessed: 0.2, interviewed: 0.05 },
 *              callMinutes: 15, voice: VOICE_MODELS, interviewers: 1, goalShare: 0.25 })
 *   → job.revenue = 100 × 8 + 40 × 60 + 20 × 12 + 5 × 220 = 4,540 EGP, and the rest
 */

import { type Egp, egp, type VoiceModels } from "@xhire/common";

import {
	type CompanySavings,
	companySavings,
	type Funnel,
	type JobEconomics,
	jobEconomics,
} from "@/cost/calc";
import { funnelFor, type Shares } from "@/cost/job";
import { jobsPostedPerMonth } from "@/cost/market";
import { employment, people, tasksFor } from "@/cost/savings";

export type Scenario = {
	/** One per funnel stage, in the funnel's order: 0.7 keeps 70% of the price. */
	grossMargins: number[];
	applicants: number;
	/** The share of applicants who reach the screening call, the assessment and the interview. */
	shares: Shares;
	/** How long the screening call runs, in minutes. */
	callMinutes: number;
	/** The speech-to-text, LLM and text-to-speech both calls run on. */
	voice: VoiceModels;
	/** Seniors in each interview, for what the company saves. */
	interviewers: number;
	/** Our share of the jobs posted each month: 0.25 runs a quarter of them. */
	goalShare: number;
};

export type Outcome = {
	/** The stages this scenario's job goes through, with their line items. */
	funnel: Funnel;
	job: JobEconomics;
	savings: CompanySavings;
	/** What the company saves minus what it pays us. */
	netSaved: Egp;
	jobsPerMonth: number;
};

export function simulate({
	grossMargins,
	applicants,
	shares,
	callMinutes,
	voice,
	interviewers,
	goalShare,
}: Scenario): Outcome {
	const jobsPerMonth = jobsPostedPerMonth * goalShare;
	const funnel = funnelFor({ shares, minutes: callMinutes, voice });
	const job = jobEconomics({ applicants, funnel, jobsPerMonth, grossMargins });
	const tasks = tasksFor({ shares, callMinutes });
	const savings = companySavings({ applicants, interviewers, tasks, people, employment });
	const netSaved = egp.of(savings.saved).minus(egp.of(job.revenue)).units;
	return { funnel, job, savings, netSaved, jobsPerMonth };
}
