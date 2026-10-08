// One job, end to end: what it costs us and what it earns, for the range of applicant
// counts we expect. How many jobs a month we run is in market.ts. A company pays
// per candidate per stage, so a job's revenue is the stage prices times the candidates
// who reach each stage.
//
// Every number below is an assumption: edit it here, and the simulator at
// /dev/pricing recomputes.

import { assessment } from "@/cost/assessment";
import type { Funnel } from "@/cost/calc";
import { interview } from "@/cost/interview";
import { screening } from "@/cost/screening";

// Applicants per job: we expect 100–250 on average. The report shows each of these.
export const applicantsPerJob = [100, 150, 200, 250];

// The gross margins we compare: the share of our price we keep after paying vendors, the
// same for every stage. The simulator prices every stage, job and month at each of these,
// and offers them as presets for its sliders.
export const grossMargins = [0.3, 0.5, 0.7];

// The share of a job's applicants who reach each stage after screening, both out of all
// applicants. savings.ts uses the same shares for the work the company would do by hand.
export type Shares = { assessed: number; interviewed: number };

// What we expect; the simulator lets you change both.
export const shares: Shares = {
	// The company invites the best fifth of applicants to the take-home assessment.
	assessed: 0.2,
	// It interviews the best quarter of those: 5% of applicants.
	interviewed: 0.05,
};

// The stages a job's applicants go through at `shares`, and the word for those who reach
// each.
export function funnelFor(shares: Shares): Funnel {
	return [
		// Every applicant is screened.
		{ stage: screening, share: 1, reached: "Screened" },
		{ stage: assessment, share: shares.assessed, reached: "Assessed" },
		{ stage: interview, share: shares.interviewed, reached: "Interviewed" },
	];
}

// The funnel at the shares we expect.
export const funnel = funnelFor(shares);
