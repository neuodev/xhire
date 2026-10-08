// One job, end to end: what it costs us and what it earns, for the range of applicant
// counts we expect. How many jobs a month we run is in market.ts. A company pays
// per candidate per stage, so a job's revenue is the stage prices times the candidates
// who reach each stage.
//
// Every number below is an assumption: edit it here, and the simulator at
// /dev/pricing recomputes.

import { assessment } from "@/cost/assessment";
import type { Funnel } from "@/cost/calc";
import { callMinutes, screeningCall } from "@/cost/call";
import { interview } from "@/cost/interview";
import { screening } from "@/cost/screening";

// Applicants per job: we expect 100–250 on average. The report shows each of these.
export const applicantsPerJob = [100, 150, 200, 250];

// The gross margins we compare: the share of our price we keep after paying vendors, the
// same for every stage. The simulator prices every stage, job and month at each of these,
// and offers them as presets for its sliders.
export const grossMargins = [0.3, 0.5, 0.7];

// The share of a job's applicants who reach each stage after screening, all out of every
// applicant: called ≥ assessed ≥ interviewed. `called` counts only while the job has a
// screening call. savings.ts uses the same shares for the work the company would do by hand.
export type Shares = { called: number; assessed: number; interviewed: number };

// What we expect; the simulator lets you change each.
export const shares: Shares = {
	// With a screening call, the best two fifths of applicants get one.
	called: 0.4,
	// The company invites the best fifth of applicants to the take-home assessment: half
	// of those called, when there is a call.
	assessed: 0.2,
	// It interviews the best quarter of those: 5% of applicants.
	interviewed: 0.05,
};

// Whether a job has a screening call before the assessment, and how long it runs.
export type Call = { on: boolean; minutes: number };

// Today's jobs have none; the simulator turns it on to try it.
export const call: Call = { on: false, minutes: callMinutes.least };

// The stages a job's applicants go through, and the word for those who reach each. The
// screening call is always listed, so every job has the same stages in the same order; a
// job without one has it inactive and sends nobody to it.
export function funnelFor({ shares, call }: { shares: Shares; call: Call }): Funnel {
	return [
		// Every applicant is screened.
		{ stage: screening, share: 1, reached: "Screened", active: true },
		{
			stage: screeningCall(call.minutes),
			share: call.on ? shares.called : 0,
			reached: "Called",
			active: call.on,
		},
		{ stage: assessment, share: shares.assessed, reached: "Assessed", active: true },
		{ stage: interview, share: shares.interviewed, reached: "Interviewed", active: true },
	];
}

// The funnel we expect.
export const funnel = funnelFor({ shares, call });
