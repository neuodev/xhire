// One pricing scenario, end to end: a job priced at the gross margins chosen for its stages,
// what the company saves on it, and what the jobs we would run make in a month. The
// simulator at /dev/pricing runs it on every change of its controls; the costs underneath
// are the model's, unchanged.

import {
	type CompanySavings,
	companySavings,
	type Funnel,
	type JobEconomics,
	jobEconomics,
} from "@/cost/calc";
import { type Call, funnelFor, type Shares } from "@/cost/job";
import { jobsPostedPerMonth } from "@/cost/market";
import { employment, people, tasksFor } from "@/cost/savings";

export type Scenario = {
	// One per funnel stage, in the funnel's order: 0.7 keeps 70% of the price.
	grossMargins: number[];
	applicants: number;
	// The share of applicants who reach the screening call, the assessment and the interview.
	shares: Shares;
	// Whether the job has a screening call, and how long it runs.
	call: Call;
	// Seniors in each interview, for what the company saves.
	interviewers: number;
	// Our share of the jobs posted each month: 0.25 runs a quarter of them.
	goalShare: number;
};

export type Outcome = {
	// The stages this scenario's job goes through, with their line items.
	funnel: Funnel;
	job: JobEconomics;
	savings: CompanySavings;
	// What the company saves minus what it pays us.
	netSavedEgp: number;
	jobsPerMonth: number;
};

export function simulate({
	grossMargins,
	applicants,
	shares,
	call,
	interviewers,
	goalShare,
}: Scenario): Outcome {
	const jobsPerMonth = jobsPostedPerMonth * goalShare;
	const funnel = funnelFor({ shares, call });
	const job = jobEconomics({ applicants, funnel, jobsPerMonth, grossMargins });
	const tasks = tasksFor({ shares, call });
	const savings = companySavings({ applicants, interviewers, tasks, people, employment });
	return { funnel, job, savings, netSavedEgp: savings.savedEgp - job.revenueEgp, jobsPerMonth };
}
