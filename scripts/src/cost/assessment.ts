// Stage 2: assessment review. The candidate solves our take-home task and submits a small
// GitHub repository; we review it and score it against the task's rubric. Nothing here
// needs Arabic: code and reviews are in English.
//
// How it runs, per candidate:
//   1. Clone the repository into a sandbox, install its dependencies and run its tests.
//      The sandbox is a Cloudflare container, separate from the engine, because it runs
//      the candidate's code.
//   2. A Claude agent explores the repository file by file, with the test output in hand,
//      and writes a review: does it solve the task, how is it structured, how is it
//      tested, what is missing.
//   3. Clef reads the task and the review and answers the rubric's questions.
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

// The task we set, and what the candidate sends back.
const task = {
	// The task brief the candidate received: what to build, constraints, what we look for.
	briefTokens: 1_000,
	// The test run's output, trimmed to the summary and the failures.
	testOutputTokens: 1_500,
};

// The agent reviewing the repository. A take-home repository is small (~20–40 source
// files), so the agent can read most of it.
const reviewer = {
	// How to review code, the review's format, the tool definitions, the brief and the
	// test output.
	promptTokens: 5_000 + task.testOutputTokens,
	// Tool calls before it writes the review: list folders, read files, read the commits.
	turns: 20,
	// Each turn: a few lines of thinking and one tool call.
	outputPerTurn: 300,
	// Each tool result: one source file or a folder listing, long files cut.
	toolResultTokens: 2_000,
	// The review, which Clef reads in step 3.
	reviewTokens: 1_500,
	// The thinking before it writes the review.
	reviewThinkingTokens: 2_000,
};

// Clef scoring the review.
const scoring = {
	// Rubric questions: a score per criterion (correctness, structure, tests, readability,
	// …) plus yes/no knockouts (runs, solves the task). Clef takes up to 64.
	questions: 15,
	tokensPerQuestion: 60,
};

// The sandbox that runs the candidate's code. Set `seconds` to 0 to review without
// running anything.
const sandbox = {
	// Clone, install dependencies, build, run the tests.
	seconds: 300,
	// Installing and testing keeps the CPU busy most of the time.
	busyShare: 0.6,
};

// Share of calls we send twice: malformed output, timeouts, provider errors.
const retryOverhead = 0.1;

// The engine's container time per candidate: mostly waiting on the sandbox and the agent.
const engine = {
	seconds: 450,
	busyShare: 0.1,
};

// ---------------------------------------------------------------------------------------
// Derived values: nothing to tune below this line, only the parameters above combined.

const scoringStateTokens = task.briefTokens + task.testOutputTokens + reviewer.reviewTokens;

export const assessment: Stage = {
	name: "Assessment review",
	items: [
		fee({
			name: "GitHub API",
			why: "Clone the repository and read its commits.",
			usdPerUse: github.usdPerRequest,
			usesPerCandidate: 5,
		}),
		container({
			name: "Sandbox",
			why: "Install, build and test the candidate's code, away from the engine.",
			instance: "standard-1",
			seconds: sandbox.seconds,
			busyShare: sandbox.busyShare,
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
			why: "Score the review and test results against the task's rubric.",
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
