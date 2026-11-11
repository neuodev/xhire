import { LLM_MODELS, STAGES, STT_MODELS, TTS_MODELS } from "@xhire/common";
import { z } from "zod";

import { SPEECH_MODELS, SUMMARY_MODELS } from "@/cost/rates";

/**
 * A pricing scenario's shape: everything the simulator at /dev/pricing sets, as cost/simulate.ts
 * runs it and the browser keeps it between visits (browser/storage.ts). On its own, apart from
 * the model, so what keeps it in the browser does not load the whole cost model. A scenario kept
 * that no longer fits (a price missing for a stage added since, a model no longer offered) does
 * not parse, and the page opens on its start instead.
 *
 *   { prices: [20, 60, 35, 220], applicants: 100, countByStage: { called: 40, … }, minutes: 15,
 *     voice: { kind: "pipeline", … }, summarizer: "claude-haiku-5-5", interviewers: 1,
 *     share: 0.25, rate: { cost: 54, price: 60 } }
 */

/** A share, from none to all: 0.25 is a quarter. */
const ShareSchema = z.number().min(0).max(1);

/** How many candidates a stage holds: at least one. */
const CandidatesSchema = z.number().int().min(1);

/**
 * The voice picked for both calls, by kind, each kind keeping its own pick so going back to it
 * finds it as it was: `kind` says which runs the calls, the pipeline's three models or one
 * speech-to-speech model.
 *
 *   { kind: "speech", pipeline: VOICE_MODELS, speech: "gpt-live-1" } → both calls on gpt-live-1
 */
const VoicePicksSchema = z.strictObject({
	kind: z.enum(["pipeline", "speech"]),
	pipeline: z.strictObject({
		stt: z.enum(STT_MODELS),
		llm: z.enum(LLM_MODELS),
		tts: z.enum(TTS_MODELS),
	}),
	speech: z.enum(SPEECH_MODELS),
});

/** The voice picked for both calls (VoicePicksSchema). */
export type VoicePicks = z.infer<typeof VoicePicksSchema>;

/**
 * Everything the simulator's controls set. A stage never holds more candidates than the one before
 * it: applicants ≥ called ≥ assessed ≥ interviewed.
 *   { applicants: 100, countByStage: { called: 40, assessed: 20, interviewed: 5 } } → fits
 *   { applicants: 100, countByStage: { called: 40, assessed: 50, interviewed: 5 } } → refused
 */
export const ScenarioSchema = z
	.strictObject({
		/**
		 * What one candidate pays at each stage, in whole pounds, in order: one per paid stage
		 * (@xhire/common, STAGES), as the cost model's funnel has (cost/job.ts).
		 */
		prices: z.array(z.number().int().nonnegative()).length(STAGES.length),
		/** Who applies to a job. */
		applicants: CandidatesSchema,
		/** How many reach the screening call, the assessment and the interview. */
		countByStage: z.strictObject({
			called: CandidatesSchema,
			assessed: CandidatesSchema,
			interviewed: CandidatesSchema,
		}),
		/** How long the screening call runs, in whole minutes. */
		minutes: z.number().int().positive(),
		/** What both calls run on. */
		voice: VoicePicksSchema,
		/** The Claude that writes every stage's summaries for the recruiter (cost/summary.ts). */
		summarizer: z.enum(SUMMARY_MODELS),
		/** Seniors in each interview, for what the company saves. */
		interviewers: z.number().int().positive(),
		/** Our share of the jobs posted each month: 0.25 runs a quarter of them; more than none. */
		share: ShareSchema.positive(),
		/** EGP per USD, two of them: what our costs are at, and what prices are set against. */
		rate: z.strictObject({
			/** What every cost is converted at: today's, 54 (rates.ts, `currency.rate`). */
			cost: z.number().positive(),
			/**
			 * What the margin presets price against, never under `cost`: 60 prices a $1 stage at 50%
			 * as 120 EGP, which keeps (120 − 54) / 120 = 55% at today's 54.
			 */
			price: z.number().positive(),
		}),
	})
	.refine(
		({ applicants, countByStage }) =>
			applicants >= countByStage.called &&
			countByStage.called >= countByStage.assessed &&
			countByStage.assessed >= countByStage.interviewed,
		{ message: "A stage holds more candidates than the one before it" },
	)
	.refine(({ rate }) => rate.price >= rate.cost, {
		message: "Prices are set against a rate lower than today's",
	});

/** Everything the simulator's controls set (ScenarioSchema). */
export type Scenario = z.infer<typeof ScenarioSchema>;
