// Stage 1: screening. We read a candidate's CV, LinkedIn and GitHub and score them against
// the job. Nothing here needs Arabic: every candidate writes in English.
//
// How it runs, per candidate:
//   1. Clean up the CV and the LinkedIn profile into plain text: no PDF, no layout, no
//      boilerplate. Our own code, so free apart from engine time.
//   2. A Claude agent explores their GitHub, reading files repository by repository, and
//      writes a digest: what they build, in what, how well, how recently. This is the
//      only place we use Claude.
//   3. Clef reads the CV, LinkedIn and GitHub digest against the job and answers the
//      rubric's questions (scores, yes/no knockouts). It bills input tokens only.
//
// Every number below is an assumption: edit it here, run `pnpm scripts cost`, and the
// report recomputes. Token counts are in tokens (~0.75 English words each).

import { agent, container, decide, fee, type Stage } from "@/cost/calc";
import { type ClaudeModel, type ClefModel, github, linkedin } from "@/cost/rates";

// The candidate's material after our cleanup. Every candidate gives us a CV, a LinkedIn
// and a GitHub.
const material = {
	// Pages in a typical CV.
	cvPages: 2,
	// Tokens per CV page as plain text: ~450 words.
	tokensPerCvPage: 600,
	// A LinkedIn profile as plain text: headline, experience, education, skills.
	linkedinProfileTokens: 1_200,
};

// Which model does what. Swap in "claude-haiku-5-5" for a cheaper explorer, or
// "clef-flash" for cheaper scoring.
const models: { githubExplorer: ClaudeModel; scoring: ClefModel } = {
	githubExplorer: "claude-sonnet-5-5",
	scoring: "clef",
};

// The agent exploring GitHub.
const githubExplorer = {
	// How to explore and judge code, the digest's format, the tool definitions, the job.
	promptTokens: 4_000,
	// Tool calls before it writes the digest: list repositories, open folders, read files,
	// skim commit history.
	turns: 15,
	// Each turn: a few lines of thinking and one tool call.
	outputPerTurn: 300,
	// Each tool result, trimmed: long files cut, lockfiles and generated code skipped.
	toolResultTokens: 2_000,
	// The digest, which Clef reads in step 3.
	digestTokens: 1_000,
	// The thinking before it writes the digest.
	digestThinkingTokens: 1_000,
};

// Clef scoring the candidate.
const scoring = {
	// The job description, part of what Clef reads.
	jobTokens: 1_500,
	// Rubric questions: a score per criterion plus yes/no knockouts. Clef takes up to 64.
	questions: 12,
	tokensPerQuestion: 60,
};

// Share of calls we send twice: malformed output, timeouts, provider errors.
const retryOverhead = 0.1;

// The engine's container time per candidate: mostly waiting on the agent's turns.
const engine = {
	seconds: 120,
	busyShare: 0.2,
};

// ---------------------------------------------------------------------------------------
// Derived values: nothing to tune below this line, only the parameters above combined.

const cvTokens = material.cvPages * material.tokensPerCvPage;
const scoringStateTokens =
	scoring.jobTokens + cvTokens + material.linkedinProfileTokens + githubExplorer.digestTokens;

export const screening: Stage = {
	name: "Screening",
	items: [
		fee({
			name: "LinkedIn profile",
			why: "Buy the public profile from a data provider.",
			usdPerUse: linkedin.usdPerProfile,
			usesPerCandidate: 1,
		}),
		fee({
			name: "GitHub API",
			why: "Serve the agent's tool calls: listings, files, commits.",
			usdPerUse: github.usdPerRequest,
			usesPerCandidate: githubExplorer.turns,
		}),
		agent({
			name: "GitHub explorer",
			why: "Explore the candidate's repositories and write a digest of their work.",
			model: models.githubExplorer,
			promptTokens: githubExplorer.promptTokens,
			turns: githubExplorer.turns,
			outputPerTurn: githubExplorer.outputPerTurn,
			toolResultTokens: githubExplorer.toolResultTokens,
			finalOutputTokens: githubExplorer.digestTokens + githubExplorer.digestThinkingTokens,
			retryOverhead,
		}),
		decide({
			name: "Clef scoring",
			why: "Score the CV, LinkedIn and GitHub digest against the job's rubric.",
			model: models.scoring,
			stateTokens: scoringStateTokens,
			questions: scoring.questions,
			tokensPerQuestion: scoring.tokensPerQuestion,
			retryOverhead,
		}),
		container({
			name: "Engine",
			why: "Clean up the CV and profile, and run the screening workflow.",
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
