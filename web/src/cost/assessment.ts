/**
 * Stage 3: assessment review, for those who passed the screening call. The candidate solves our
 * take-home task in a GitHub repository; we judge it against the task's rubric, as the engine
 * does (engine/src/workflows/application/assessment.ts): one live Clef request, and the score
 * itself is our own arithmetic (engine/src/scoring/assessment.ts), so free. Then Claude writes
 * its summary for the recruiter (summary.ts), an estimate until it runs on real applications.
 *
 * How it runs, per candidate:
 *   1. At submission, the repository is archived with git (a bundle in R2) and its issues and
 *      pull requests read from GitHub's API: free, on the engine.
 *   2. Released by the job, our code reads the archive back: the tree, the commits, and the
 *      files that fit, the README, manifests, sources and tests first.
 *   3. One Clef request reads the task, tree, files, commits, pull requests and issues, up to
 *      140,000 characters, and answers a question per rubric check and up to 9 on quality
 *      (security, tests, structure, errors, docs, architecture, commits, pull requests, issues).
 *   4. A summary, from the same text and what Clef found.
 *
 * Its size is measured from a real application's request (e05283d7, 2026-11-10: its
 * `model_usage` row): 25,440 input tokens as Clef counted them. Edit it here, and the simulator
 * at /dev/pricing recomputes.
 */

import type { LlmModel } from "@xhire/common";

import { clefItem, type Stage } from "@/cost/calc";
import type { ClefModel } from "@/cost/rates";
import { costSummary } from "@/cost/summary";

/** The Clef model judging the submission. Swap in "clef-flash" for a cheaper one. */
const model: ClefModel = "clef";

/** What a question adds to a Clef request, with its options or scale. */
const TOKENS_PER_QUESTION = 60;

/**
 * The Clef request, its questions and the state it reads, sized so the two add up to what the
 * measured request read: 24,180 + 21 × 60 = 25,440 tokens. 21 questions: 12 rubric checks and
 * the 9 quality ones.
 */
const request = {
	stateTokens: 24_180,
	questions: 21,
};

/**
 * The assessment review, as the simulator at /dev/pricing prices it, per candidate, its summary
 * written by `summarizer`.
 */
export function assessmentFor({ summarizer }: { summarizer: LlmModel }): Stage {
	return {
		name: "Assessment review",
		items: [
			clefItem({
				name: "Clef: submission",
				why: "Judge the repository against the task's rubric and on its quality.",
				model,
				stateTokens: request.stateTokens,
				questions: request.questions,
				tokensPerQuestion: TOKENS_PER_QUESTION,
				requestsPerCandidate: 1,
			}),
			costSummary({
				subject: "submission",
				model: summarizer,
				sources: request.stateTokens,
				findings: request.questions,
			}),
		],
		pricing: {
			roundUpTo: 1,
		},
	};
}
