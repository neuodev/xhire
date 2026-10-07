// Stage 2: assessment review. The candidate solves our take-home task and submits a small
// GitHub repository; we review it and score it against the task's rubric. Nothing here
// needs Arabic: code and reviews are in English.
//
// How it runs, per candidate:
//   1. A Claude agent explores the repository file by file through the GitHub API and
//      writes a review: does it solve the task, how is it structured, how is it tested,
//      what is missing. We never run the candidate's code.
//   2. Clef reads the task and the review and answers the rubric's questions.
//
// Every number below is an assumption: edit it here, run `pnpm scripts cost`, and the
// report recomputes. Token counts are in tokens (~0.75 English words each).

import { agent, container, decide, fee, type Stage } from "@/cost/calc";
import { type ClaudeModel, type ClefModel, github } from "@/cost/rates";

// Which model does what. Swap in "claude-haiku-5-5" for a cheaper reviewer, or
// "clef-flash" for cheaper scoring.
const models: { reviewer: ClaudeModel; scoring: ClefModel } = {
	reviewer: "claude-sonnet-5-5",
	scoring: "clef",
};

// The task we set: what to build, constraints, what we look for.
const task = {
	briefTokens: 1_000,
};

// The agent reviewing the repository. A take-home repository is small (~20–40 source
// files), so the agent can read most of it.
const reviewer = {
	// How to review code, the review's format, the tool definitions and the brief.
	promptTokens: 5_000,
	// Tool calls before it writes the review: list folders, read files and tests, read the
	// commits.
	turns: 20,
	// Each turn: a few lines of thinking and one tool call.
	outputPerTurn: 300,
	// Each tool result: one source file or a folder listing, long files cut.
	toolResultTokens: 2_000,
	// The review, which Clef reads in step 2.
	reviewTokens: 1_500,
	// The thinking before it writes the review.
	reviewThinkingTokens: 2_000,
};

// Clef scoring the review.
const scoring = {
	// Rubric questions: a score per criterion (correctness, structure, tests, readability,
	// …) plus yes/no knockouts (solves the task, has tests). Clef takes up to 64.
	questions: 15,
	tokensPerQuestion: 60,
};

// Share of calls we send twice: malformed output, timeouts, provider errors.
const retryOverhead = 0.1;

// The engine's container time per candidate: mostly waiting on the agent's turns.
const engine = {
	seconds: 150,
	busyShare: 0.2,
};

// ---------------------------------------------------------------------------------------
// Derived values: nothing to tune below this line, only the parameters above combined.

const scoringStateTokens = task.briefTokens + reviewer.reviewTokens;

export const assessment: Stage = {
	name: "Assessment review",
	items: [
		fee({
			name: "GitHub API",
			why: "Serve the agent's tool calls: listings, files, commits.",
			usdPerUse: github.usdPerRequest,
			usesPerCandidate: reviewer.turns,
		}),
		agent({
			name: "Code reviewer",
			why: "Explore the repository and write a review of the submission.",
			model: models.reviewer,
			promptTokens: reviewer.promptTokens,
			turns: reviewer.turns,
			outputPerTurn: reviewer.outputPerTurn,
			toolResultTokens: reviewer.toolResultTokens,
			finalOutputTokens: reviewer.reviewTokens + reviewer.reviewThinkingTokens,
			retryOverhead,
		}),
		decide({
			name: "Clef scoring",
			why: "Score the review against the task's rubric.",
			model: models.scoring,
			stateTokens: scoringStateTokens,
			questions: scoring.questions,
			tokensPerQuestion: scoring.tokensPerQuestion,
			retryOverhead,
		}),
		container({
			name: "Engine",
			why: "Run the assessment workflow.",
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
