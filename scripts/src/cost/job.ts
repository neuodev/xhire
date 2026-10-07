// One job, end to end: what it costs us and what it earns, for the range of applicant
// counts we expect, and how many such jobs a month the market gives us. A company pays
// per candidate per stage, so a job's revenue is the stage prices times the candidates
// who reach each stage.
//
// Every number below is an assumption: edit it here, run `pnpm scripts cost`, and the
// report recomputes.

import { assessment } from "@/cost/assessment";
import type { Funnel } from "@/cost/calc";
import { screening } from "@/cost/screening";

// Applicants per job: we expect 100–250 on average. The report shows each of these.
export const applicantsPerJob = [100, 150, 200, 250];

// The share of a job's applicants who reach each stage, and the word for them.
export const funnel: Funnel = [
	// Every applicant is screened.
	{ stage: screening, share: 1, reached: "Screened" },
	// The company invites the best fifth of them to the take-home assessment.
	{ stage: assessment, share: 0.2, reached: "Assessed" },
	// The interview joins here once its stage is estimated, e.g.
	// { stage: interview, share: 0.05, reached: "Interviewed" },
];

// The market, in jobs posted per month, narrowed step by step to the jobs we can win.
export const market = {
	// TAM: every job posted in Egypt in a month, all sectors and sites. Wuzzuf alone
	// carries ~2,700 of them.
	jobsPostedPerMonth: 8_000,
	// Share of those that are tech roles. Assumed: we found no public breakdown of
	// Egyptian job posts by sector.
	techShare: 0.15,
	// Share of tech roles that are software development, the roles our GitHub screening
	// and code assessment fit: 58% of openings at ITIDA's 2023–24 employment fairs.
	softwareShare: 0.58,
	// SOM: the share of those software jobs we win. Sets how many jobs share the fixed
	// monthly bills.
	captureShare: 0.02,
};

// ---------------------------------------------------------------------------------------
// Derived values: nothing to tune below this line, only the parameters above combined.

// SAM: software development jobs posted per month.
export const serviceableJobsPerMonth =
	market.jobsPostedPerMonth * market.techShare * market.softwareShare;
// SOM: the jobs we run per month.
export const jobsPerMonth = serviceableJobsPerMonth * market.captureShare;
