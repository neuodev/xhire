import { LLM_MODELS, STAGES, STT_MODELS, TTS_MODELS } from "@xhire/common";
import { z } from "zod";

import { SPEECH_MODELS } from "@/cost/rates";

/**
 * A pricing scenario's shape: everything the simulator at /dev/pricing sets, as cost/simulate.ts
 * runs it and the browser keeps it between visits (browser/storage.ts). On its own, apart from
 * the model, so what keeps it in the browser does not load the whole cost model. A scenario kept
 * that no longer fits (a price missing for a stage added since, a model no longer offered) does
 * not parse, and the page opens on its start instead.
 *
 *   { prices: [8, 60, 12, 220], applicants: 100, shares: { called: 0.4, … }, callMinutes: 15,
 *     voice: { kind: "pipeline", … }, summarizer: "claude-haiku-5-5", interviewers: 1,
 *     goalShare: 0.25, usdToEgp: 53 }
 */

/** A share of applicants, from none to all: 0.4 is two fifths. */
const ShareSchema = z.number().min(0).max(1);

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

/** Everything the simulator's controls set. */
export const ScenarioSchema = z.strictObject({
	/**
	 * What one candidate pays at each stage, in whole pounds, in order: one per paid stage
	 * (@xhire/common, STAGES), as the cost model's funnel has (cost/job.ts).
	 */
	prices: z.array(z.number().int().nonnegative()).length(STAGES.length),
	/** Who applies to a job. */
	applicants: z.number().int().positive(),
	/** The share of applicants who reach the screening call, the assessment and the interview. */
	shares: z.strictObject({ called: ShareSchema, assessed: ShareSchema, interviewed: ShareSchema }),
	/** How long the screening call runs, in whole minutes. */
	callMinutes: z.number().int().positive(),
	/** What both calls run on. */
	voice: VoicePicksSchema,
	/** The Claude that writes every stage's summaries for the recruiter (cost/summary.ts). */
	summarizer: z.enum(LLM_MODELS),
	/** Seniors in each interview, for what the company saves. */
	interviewers: z.number().int().positive(),
	/** Our share of the jobs posted each month: 0.25 runs a quarter of them; more than none. */
	goalShare: ShareSchema.positive(),
	/**
	 * The EGP per USD every cost is converted at: 60 assumes a
	 * stable 60 pounds a dollar, whatever today's rate (rates.ts, `currency.usdToEgp`).
	 */
	usdToEgp: z.number().positive(),
});

/** Everything the simulator's controls set (ScenarioSchema). */
export type Scenario = z.infer<typeof ScenarioSchema>;
