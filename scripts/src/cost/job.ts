// One job, end to end: what it costs us and what it earns, for the range of applicant
// counts we expect. How many jobs a month we run is in market.ts. A company pays
// per candidate per stage, so a job's revenue is the stage prices times the candidates
// who reach each stage.
//
// Every number below is an assumption: edit it here, run `pnpm scripts cost`, and the
// report recomputes.

import { assessment } from "@/cost/assessment";
import type { Funnel } from "@/cost/calc";
import { interview } from "@/cost/interview";
import { screening } from "@/cost/screening";

// Applicants per job: we expect 100–250 on average. The report shows each of these.
export const applicantsPerJob = [100, 150, 200, 250];

// The share of a job's applicants who reach each stage, and the word for them.
export const funnel: Funnel = [
	// Every applicant is screened.
	{ stage: screening, share: 1, reached: "Screened" },
	// The company invites the best fifth of them to the take-home assessment.
	{ stage: assessment, share: 0.2, reached: "Assessed" },
	// The company interviews the best quarter of those: 5% of applicants.
	{ stage: interview, share: 0.05, reached: "Interviewed" },
];
