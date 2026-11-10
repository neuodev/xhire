/**
 * A stage's summary: a few plain sentences a busy recruiter reads in seconds, of what the stage
 * found, written in English and Arabic, the recruiter shown the one of their language. One
 * per subject: the CV, the LinkedIn and the GitHub (analysis), the submission (assessment), and
 * each interview (screening, technical).
 *
 * How the engine writes one (branch feat/stage-summaries, engine/src/summary): one Claude request
 * per subject, batched in production, at low effort. It reads the very text Clef read for the
 * stage, then Clef's findings, and answers in ARQ's order: the job, the candidate and the findings
 * in its own words, the evidence, the summary, then its checks. One answer carries both languages.
 * The branch writes them with Sonnet; we price them on Haiku unless the simulator picks Sonnet.
 *
 * Every number here is an estimate until summaries run on real applications: re-measure them
 * from `model_usage` (task `summary`) once they do. Edit them here, and the simulator at
 * /dev/pricing recomputes.
 */

import type { LlmModel } from "@xhire/common";

import { claudeItem, type LineItem } from "@/cost/calc";

/**
 * The model we price summaries on, as the simulator opens: Haiku, a twentieth of Sonnet's price,
 * until real summaries show whether it writes them well enough.
 */
export const usualSummarizer: LlmModel = "claude-haiku-5-5";

/**
 * What every request sends first, the same for every candidate, so cached: the system prompt (the
 * role, how to read the message, the stage's own rules, how to write) and the ARQ schema.
 */
const INSTRUCTIONS_TOKENS = 1_500;

/** Requests that share one cache write: the Batch API caches on a best-effort basis only. */
const REQUESTS_PER_CACHE_WRITE = 10;

/** One of Clef's findings, as the message lists it: "- seniority: senior (80%). Owns …". */
const TOKENS_PER_FINDING = 50;

/**
 * The answer: the ARQ recap, evidence, English summary and checks (the engine's "some 1,500
 * tokens"), plus the Arabic summary, a couple of sentences, ~60 words at 1.3 tokens a word, twice
 * that in Arabic: 60 × 1.3 × 2 ≈ 150.
 */
const answerTokens = { english: 1_500, arabic: 150 };

/** Thinking before the answer, at low effort: the schema walks it through. */
const THINKING_TOKENS = 1_000;

/**
 * Costs writing a summary on `model`, once per candidate, as a line item: it reads the `sources`
 * Clef read and its `findings`, and writes both languages, batched. The CV's: 1,958 tokens of job
 * and CV, 6 findings:
 *
 *   in      1,958 + 6 × 50 = 2,258 fresh; of the 1,500 cached, 150 written and 1,350 read
 *   out     1,500 + 150 = 1,650, + 1,000 thinking
 *   Sonnet  (2,258 × 2 + 2,650 × 10 + 150 × 2.5 + 1,350 × 0.1) / 1,000,000 × 0.5 = $0.0158
 *           ≈ 0.84 EGP at 53
 *   Haiku   (2,258 × 0.1 + 2,650 × 0.5 + 150 × 0.125 + 1,350 × 0.01) / 1,000,000 × 0.5 = $0.00079
 *           ≈ 0.04 EGP at 53
 */
export function costSummary(summary: {
	/** What it summarises, as the costs table names it: "CV", "submission". */
	subject: string;
	/** The Claude that writes it. */
	model: LlmModel;
	/** The text it reads, the same Clef read for the stage. */
	sources: number;
	/** Clef's findings, one per question it answered. */
	findings: number;
}): LineItem {
	return claudeItem({
		name: `Summary: ${summary.subject}`,
		why: "Write what the stage found in a few sentences, in English and Arabic, for the recruiter.",
		model: summary.model,
		cachedPrefixTokens: INSTRUCTIONS_TOKENS,
		candidatesPerCacheWrite: REQUESTS_PER_CACHE_WRITE,
		inputTokens: summary.sources + summary.findings * TOKENS_PER_FINDING,
		outputTokens: answerTokens.english + answerTokens.arabic,
		thinkingTokens: THINKING_TOKENS,
		batch: true,
		callsPerCandidate: 1,
	});
}
