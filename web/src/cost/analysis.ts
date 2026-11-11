/**
 * Stage 1: analysis. We read a candidate's LinkedIn, CV and GitHub, which every candidate gives,
 * and score them against the job, as the engine does (engine/src/workflows/application/analysis.ts).
 * Every judgement is a live Clef request, and the score itself is our own arithmetic
 * (engine/src/scoring/analysis.ts), so free. Then Claude writes each source's summary for the
 * recruiter (summary.ts), an estimate until it runs on real applications.
 *
 * How it runs, per candidate:
 *   1. LinkedIn, through HarvestAPI's Apify actors: the profile, then its last 5 posts of the
 *      last year; comments are skipped for now (engine/src/activities/linkedin). Then one Clef request
 *      reads them with the CV and the profile photo: timeline, titles, activity, each
 *      recommendation.
 *   2. CV: one Clef request reads it against the job, 6 questions (engine/src/activities/cv).
 *   3. GitHub (engine/src/activities/github). Its API is free.
 *      - Clef picks the repositories worth reading: one question per repository, up to 64; it
 *        keeps at most 5.
 *      - Clef sorts their pull requests by kind: one question per pull request, up to 20.
 *      - For each kept repository, our code picks its files (README, manifests, the largest
 *        sources and tests: no model), and one Clef request judges it, up to 7 questions.
 *   4. A summary of each source read, from the text Clef read and what it found: the GitHub's
 *      from the text it picked the repositories from, its code left out.
 *
 * Every size below is measured from a real application's requests (e05283d7, 2026-11-10: its
 * `model_usage` rows), the input tokens of each Clef request as Clef counted them. Edit them
 * here, and the simulator at /dev/pricing recomputes.
 */

import { buildClefItem, buildFeeItem, type Stage } from "@/cost/calc";
import { apify, type ClefModel, type SummaryModel } from "@/cost/rates";
import { costSummary } from "@/cost/summary";

/** The Clef model every request here runs on. Swap in "clef-flash" for a cheaper one. */
const model: ClefModel = "clef";

/** What a question adds to a Clef request, with its options or scale. */
const TOKENS_PER_QUESTION = 60;

/**
 * What HarvestAPI's actors read of a profile: its last 5 posts at most, and no comments, which the
 * engine skips for now (engine/src/linkedin/criteria.ts, MAX_POSTS).
 */
const linkedinReads = {
	posts: 5,
};

/**
 * Each Clef request, the questions it asks and the state it reads (in tokens), sized so the two add
 * up to what the measured request read:
 *   LinkedIn  13,982 tokens: the job, profile, posts, comments, CV and photo, ~15 questions;
 *             measured before comments were skipped and posts cut to 5, so it errs high
 *   CV         2,318 tokens: the job and the CV, 6 questions
 *   pick      26,199 tokens: each repository's summary and README opening, a question each
 *   pulls     13,109 tokens: each pull request's title and body, a question each
 *   repo       9,478 tokens: one repository's README, tree, manifests, commits, sources and
 *              tests (47,388 for 5), 7 questions
 */
const requests = {
	linkedin: { state: 13_080, questions: 15 },
	cv: { state: 1_958, questions: 6 },
	pick: { state: 23_799, questions: 40 },
	pulls: { state: 11_909, questions: 20 },
	repository: { state: 9_058, questions: 7 },
};

/** The most repositories Clef keeps to read, as it did for the measured application. */
const reposRead = 5;

// ---------------------------------------------------------------------------------------
// Derived values: nothing to tune below this line, only the parameters above combined.

/**
 * What the GitHub's findings are: each kept repository's answers and each pull request's kind.
 *   5 × 7 + 20 = 55
 */
const githubFindings = reposRead * requests.repository.questions + requests.pulls.questions;

/**
 * Builds the analysis stage, as the simulator at /dev/pricing prices it, per candidate, its
 * summaries written by `summarizer`.
 */
export function buildAnalysisStage({ summarizer }: { summarizer: SummaryModel }): Stage {
	return {
		name: "Analysis",
		items: [
			buildFeeItem({
				name: "LinkedIn profile",
				why: "Read the public profile through HarvestAPI's Apify actor.",
				vendor: "apify",
				price: apify.usd.profile,
				unit: "profile",
				uses: 1,
			}),
			buildFeeItem({
				name: "LinkedIn posts",
				why: "Read the last year's posts, 5 at most.",
				vendor: "apify",
				price: apify.usd.item,
				unit: "item",
				uses: linkedinReads.posts,
			}),
			buildClefItem({
				name: "Clef: LinkedIn",
				why: "Judge the profile, posts and photo against the CV and the job.",
				model,
				tokens: { state: requests.linkedin.state, question: TOKENS_PER_QUESTION },
				questions: requests.linkedin.questions,
				requests: 1,
			}),
			buildClefItem({
				name: "Clef: CV",
				why: "Judge the CV against the job.",
				model,
				tokens: { state: requests.cv.state, question: TOKENS_PER_QUESTION },
				questions: requests.cv.questions,
				requests: 1,
			}),
			buildClefItem({
				name: "Clef: pick repos",
				why: "Pick the repositories most worth reading, at most 5.",
				model,
				tokens: { state: requests.pick.state, question: TOKENS_PER_QUESTION },
				questions: requests.pick.questions,
				requests: 1,
			}),
			buildClefItem({
				name: "Clef: pull requests",
				why: "Sort the candidate's pull requests by kind.",
				model,
				tokens: { state: requests.pulls.state, question: TOKENS_PER_QUESTION },
				questions: requests.pulls.questions,
				requests: 1,
			}),
			buildClefItem({
				name: "Clef: each repo",
				why: "Judge a kept repository: complexity, commits, docs, structure, tests, errors, security.",
				model,
				tokens: { state: requests.repository.state, question: TOKENS_PER_QUESTION },
				questions: requests.repository.questions,
				requests: reposRead,
			}),
			costSummary({
				subject: "LinkedIn",
				model: summarizer,
				sources: requests.linkedin.state,
				findings: requests.linkedin.questions,
			}),
			costSummary({
				subject: "CV",
				model: summarizer,
				sources: requests.cv.state,
				findings: requests.cv.questions,
			}),
			costSummary({
				subject: "GitHub",
				model: summarizer,
				sources: requests.pick.state,
				findings: githubFindings,
			}),
		],
		pricing: {
			step: 1,
		},
	};
}
