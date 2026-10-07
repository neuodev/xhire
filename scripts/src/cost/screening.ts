// Stage 1: screening. We read a candidate's CV, GitHub and LinkedIn and score them against
// the job. Nothing here is live, so every call goes through the Batch API at half price,
// and nothing here needs Arabic fluency, so it runs on the cheapest model.
//
// How it runs, per candidate:
//   1. Fetch their GitHub profile and top repositories (free API), and have Claude boil
//      them down to a short digest. Only for candidates who list a GitHub.
//   2. Buy their public LinkedIn profile from a data provider. Only for candidates who
//      list one.
//   3. One Claude call reads the CV, the LinkedIn profile and the GitHub digest against
//      the job and its rubric, and returns a scorecard.
//
// Every number below is an assumption: edit it here, run `pnpm scripts cost`, and the
// report recomputes. Token counts are in tokens (~0.75 English words each).

import { container, fee, llm, type Stage } from "@/cost/calc";
import { type ClaudeModel, github, linkedin } from "@/cost/rates";

// Who comes through screening, out of every 100 candidates.
const candidates = {
	// Share who list a LinkedIn profile.
	withLinkedin: 0.8,
	// Share who list a GitHub profile.
	withGithub: 0.6,
	// Share whose CV and profiles are in Arabic.
	writingInArabic: 0.3,
};

// Arabic text takes ~1.5–2.5× the tokens of the same text in English.
const arabicTokenMultiplier = 2;

// The candidate's own material.
const material = {
	// Pages in a typical CV.
	cvPages: 2,
	// Tokens per CV page. We send the PDF as is, and Claude bills each page as its text
	// plus an image of the page: ~1,500. Extracting the text ourselves first drops this to
	// ~700, at the cost of losing layout.
	tokensPerCvPage: 1_500,
	// A LinkedIn profile as the data provider returns it (JSON): headline, experience,
	// education, skills.
	linkedinProfileTokens: 2_500,
	// The GitHub profile: bio, pinned repositories, contribution summary.
	githubProfileTokens: 500,
	// Repositories we read per candidate: their top ones by stars and recent activity.
	githubRepos: 5,
	// Per repository: README excerpt, file tree, languages, last 20 commit messages.
	tokensPerRepo: 3_000,
};

// Our own prompts. These are the same for every candidate of a job, so they are cached.
const prompts = {
	// How to digest a GitHub profile, and the digest's format.
	digestInstructions: 800,
	// How to screen, the scoring scale, the scorecard's format.
	screeningInstructions: 1_500,
	// The job description and its rubric.
	job: 1_500,
	// Candidates of the same job that share one cache write. The cache lives 5 minutes,
	// and the Batch API only caches on a best-effort basis, so this stays modest.
	candidatesPerCacheWrite: 10,
};

// What the model writes back.
const answers = {
	// The GitHub digest: what they build, in what, how well, how recently.
	digestOutput: 800,
	digestThinking: 500,
	// The scorecard: a score and a line of evidence per rubric criterion, and a verdict.
	scorecardOutput: 700,
	scorecardThinking: 1_500,
};

// Which model does what. Swap in "claude-sonnet-5-5" to see the cost of a stronger judge.
const models: Record<"digest" | "screening", ClaudeModel> = {
	digest: "claude-haiku-5-5",
	screening: "claude-haiku-5-5",
};

// Share of calls we send twice: malformed output, timeouts, provider errors.
const retryOverhead = 0.1;

// The engine's container time per candidate: mostly waiting on the batch and the APIs.
const engine = {
	seconds: 30,
	busyShare: 0.2,
};

// ---------------------------------------------------------------------------------------
// Derived values: nothing to tune below this line, only the parameters above combined.

// On average, how much longer a candidate's text is for being sometimes in Arabic.
const languageFactor = 1 + candidates.writingInArabic * (arabicTokenMultiplier - 1);

const cvTokens = material.cvPages * material.tokensPerCvPage * languageFactor;
// Expected tokens: candidates without a LinkedIn or GitHub contribute none.
const linkedinTokens = material.linkedinProfileTokens * languageFactor * candidates.withLinkedin;
const githubDigestTokens = answers.digestOutput * candidates.withGithub;
const githubRawTokens =
	material.githubProfileTokens + material.githubRepos * material.tokensPerRepo;

export const screening: Stage = {
	name: "Screening",
	items: [
		fee({
			name: "GitHub API",
			why: "Fetch the profile and top repositories.",
			usdPerUse: github.usdPerRequest,
			share: candidates.withGithub,
		}),
		llm({
			name: "GitHub digest",
			why: "Boil the profile and repositories down to a short digest for the judge.",
			model: models.digest,
			cachedPrefixTokens: prompts.digestInstructions,
			candidatesPerCacheWrite: prompts.candidatesPerCacheWrite,
			inputTokens: githubRawTokens,
			outputTokens: answers.digestOutput,
			thinkingTokens: answers.digestThinking,
			batch: true,
			retryOverhead,
			share: candidates.withGithub,
		}),
		fee({
			name: "LinkedIn profile",
			why: "Buy the public profile from a data provider.",
			usdPerUse: linkedin.usdPerProfile,
			share: candidates.withLinkedin,
		}),
		llm({
			name: "Screening scorecard",
			why: "Score the CV, LinkedIn and GitHub digest against the job's rubric.",
			model: models.screening,
			cachedPrefixTokens: prompts.screeningInstructions + prompts.job,
			candidatesPerCacheWrite: prompts.candidatesPerCacheWrite,
			inputTokens: cvTokens + linkedinTokens + githubDigestTokens,
			outputTokens: answers.scorecardOutput,
			thinkingTokens: answers.scorecardThinking,
			batch: true,
			retryOverhead,
			share: 1,
		}),
		container({
			name: "Engine",
			why: "Run the screening workflow on Cloudflare Containers.",
			instance: "basic",
			seconds: engine.seconds,
			busyShare: engine.busyShare,
		}),
	],
	pricing: {
		grossMargin: 0.7,
		roundUpToEgp: 1,
	},
};
