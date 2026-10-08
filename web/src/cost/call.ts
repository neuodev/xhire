// Stage 2, when a job has one: the screening call. A short live voice call, 15 to 30
// minutes, in which the candidate walks through their experience and answers questions on
// it. It sits between screening and the assessment: only candidates who pass it get the
// take-home. The interview's agent holds it (interview.ts), so it costs the same per
// minute; it differs in what the agent knows going in and how much the report says.
//
// Every number below is an assumption: edit it here, and the simulator at
// /dev/pricing recomputes. Token counts are in tokens.

import type { Stage } from "@/cost/calc";
import { voiceCall } from "@/cost/interview";

// How long a call runs. The simulator lets you pick within this range.
export const callMinutes = { least: 15, most: 30 };

// A screening call of `minutes` minutes.
export function screeningCall(minutes: number): Stage {
	return voiceCall({
		name: "Screening call",
		minutes,
		plan: {
			// The job, CV, LinkedIn and screening scorecard; no assessment yet.
			candidateTokens: 5_000,
			planTokens: 800,
			thinkingTokens: 1_000,
		},
		promptTokens: 5_000,
		report: {
			// It decides who gets the take-home, not who is hired: Sonnet is enough.
			model: "claude-sonnet-5-5",
			reportTokens: 1_200,
			thinkingTokens: 2_000,
		},
		// Experience, communication and fit, plus knockouts.
		rubricQuestions: 12,
		pricing: { roundUpToEgp: 5 },
	});
}
