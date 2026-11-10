/**
 * Stage 2: the screening interview. A short live video interview in which the candidate
 * walks through their experience and answers questions on it. It sits between screening and the
 * assessment: only candidates who pass it get the take-home.
 *
 * The interview's agent holds it (interview.ts builds both with `voiceCall`), so a minute of
 * it costs what a minute of the interview does. It differs in what the agent knows going in
 * (no assessment yet), how much the report says, and how many rubric questions Clef answers.
 *
 *   15 minutes ≈ 20.42 EGP per candidate; 30 minutes ≈ 39 EGP (speech and voice scale with
 *   the minutes, the plan and the report barely move)
 *
 * Every number below is an assumption: edit it here, and the simulator at
 * /dev/pricing recomputes. Token counts are in tokens.
 */

import type { LlmModel } from "@xhire/common";

import type { Stage } from "@/cost/calc";
import { type CallVoice, voiceCall } from "@/cost/interview";

/** How long a call runs: `usual` is what we plan for; the simulator tries any length. */
export const callMinutes = { usual: 15 };

/**
 * A screening call of `minutes` minutes on the given voice (the pipeline, or a speech-to-speech
 * model), its summary written by `summarizer`.
 */
export function screeningCall({
	minutes,
	voice,
	summarizer,
}: {
	minutes: number;
	voice: CallVoice;
	summarizer: LlmModel;
}): Stage {
	return voiceCall({
		name: "Screening interview",
		minutes,
		voice,
		summarizer,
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
		pricing: { roundUpTo: 5 },
	});
}
