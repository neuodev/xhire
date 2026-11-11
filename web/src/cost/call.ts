/**
 * Stage 2: the screening interview. A short live video interview in which the candidate
 * walks through their experience and answers questions on it. It sits between screening and the
 * assessment: only candidates who pass it get the take-home.
 *
 * The interview's agent holds it (interview.ts builds both with `buildCallStage`), so a minute of
 * it costs what a minute of the interview does. It differs in what the agent knows going in
 * (no assessment yet), and in what Clef reads to evaluate it: one request, over the whole call.
 *
 * Measured where it says so; every other number below is an assumption: edit it here, and the
 * simulator at /dev/pricing recomputes. Token counts are in tokens.
 */

import type { Stage } from "@/cost/calc";
import { buildCallStage, type CallVoice } from "@/cost/interview";
import type { SummaryModel } from "@/cost/rates";

/** How long a call runs: `usual` is what we plan for; the simulator tries any length. */
export const callMinutes = { usual: 15 };

/**
 * Builds a screening call of `minutes` minutes on the given voice (the pipeline, or a
 * speech-to-speech model), its summary written by `summarizer`.
 */
export function buildScreeningStage({
	minutes,
	voice,
	summarizer,
}: {
	minutes: number;
	voice: CallVoice;
	summarizer: SummaryModel;
}): Stage {
	return buildCallStage({
		name: "Screening interview",
		minutes,
		voice,
		summarizer,
		plan: {
			// The job, CV, LinkedIn and screening scorecard; no assessment yet.
			input: 5_000,
			output: 800,
			thinking: 1_000,
		},
		// The first request of two real screening calls wrote 6,872 and 7,024 tokens to the cache.
		prompt: 7_000,
		// One Clef request reads the job, the CV, what the analysis found, the plan and the notes, with
		// the whole transcript, and answers ~18 questions: the ~6 things the call tests and one per
		// question asked (engine/src/interview/screening/questions.ts). Two real ones read 6,245 and
		// 5,608 tokens after 6-minute calls, whose transcript is ~1,740 (estimateTalk): the context is
		// what is left, 6,245 − 1,740 − 18 × 60 ≈ 3,400.
		evaluations: [{ name: "Clef evaluation", context: 3_400, share: 1, questions: 18 }],
		pricing: { step: 5 },
	});
}
