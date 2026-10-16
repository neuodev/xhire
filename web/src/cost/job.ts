/**
 * One job, end to end: the stages its applicants go through and how many reach each. A
 * company pays per candidate per stage, so a job's revenue is each stage's price times the
 * candidates who reach it. How many jobs a month we run is in market.ts.
 *
 * A job's stages, in order, each holding at most the candidates of the one before it:
 *
 *   screening (every applicant) → screening call → assessment → interview
 *
 * Every number below is an assumption: edit it here, and the simulator at
 * /dev/pricing recomputes.
 */

import { VOICE_MODELS, type VoiceModels } from "@xhire/common";

import { assessment } from "@/cost/assessment";
import type { Funnel } from "@/cost/calc";
import { callMinutes, screeningCall } from "@/cost/call";
import { interviewCall } from "@/cost/interview";
import { screening } from "@/cost/screening";

/** Applicants per job: we expect 100–250 on average. The simulator offers each as a preset. */
export const applicantsPerJob = [100, 150, 200, 250];

/**
 * The gross margins we compare: the share of our price we keep after paying vendors, the
 * same for every stage. The simulator sets every stage beside each of these.
 */
export const grossMargins = [0.3, 0.5, 0.7];

/**
 * The share of a job's applicants who reach each stage after screening, each out of ALL
 * applicants (not out of the stage before), so called ≥ assessed ≥ interviewed. savings.ts
 * uses the same shares for the work the company would do by hand.
 *
 *   100 applicants at { called: 0.4, assessed: 0.2, interviewed: 0.05 }
 *   → 40 get the screening call, 20 of them the assessment, 5 of those the interview
 */
export type Shares = { called: number; assessed: number; interviewed: number };

/** What we expect; the simulator lets you change each. */
export const shares: Shares = {
	/** The best two fifths of applicants get the screening call. */
	called: 0.4,
	/** Half of those called pass it and get the take-home assessment: a fifth of applicants. */
	assessed: 0.2,
	/** The company interviews the best quarter of those: 5% of applicants. */
	interviewed: 0.05,
};

/**
 * The stages a job's applicants go through, with the share of applicants who reach each and
 * the word for them, for a screening call of `minutes` minutes (its cost grows with them),
 * both calls on the `voice` models.
 */
export function funnelFor({
	shares,
	minutes,
	voice,
}: {
	shares: Shares;
	minutes: number;
	voice: VoiceModels;
}): Funnel {
	return [
		{ stage: screening, share: 1, reached: "Screened" },
		{ stage: screeningCall({ minutes, voice }), share: shares.called, reached: "Called" },
		{ stage: assessment, share: shares.assessed, reached: "Assessed" },
		{ stage: interviewCall(voice), share: shares.interviewed, reached: "Interviewed" },
	];
}

/** The funnel we expect: the call at its usual length, on the agent's own voice models. */
export const funnel = funnelFor({ shares, minutes: callMinutes.usual, voice: VOICE_MODELS });
