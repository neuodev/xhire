/**
 * Stage 3: assessment review, for those who passed the screening call. The candidate solves
 * our take-home task and submits a small GitHub repository; we review it and score it
 * against the task's rubric. Nothing here needs Arabic: code and reviews are in English.
 *
 * This is the tech take-home. Non-tech roles will get their own kind of task (a written
 * case, say), which we have not designed yet; until then we estimate every assessment as
 * this one. A written case is shorter than a repository, so this errs high.
 *
 * How it runs, per candidate:
 *   1. Download the repository (one GitHub API request) and pack it into one text: the
 *      file tree, every source file, the commit log. Lockfiles, generated code and
 *      binaries are left out. We never run the candidate's code.
 *   2. One Claude call reads the packed repository against the brief and writes a review:
 *      does it solve the task, how is it structured, how is it tested, what is missing.
 *      Nobody waits on it, so it goes through the Batch API at half price.
 *   3. Clef reads the brief and the review and answers the rubric's questions.
 *
 * Every number below is an assumption: edit it here, and the simulator at
 * /dev/pricing recomputes. Token counts are in tokens (~0.75 English words each).
 */

import { container, decide, fee, llm, type Stage } from "@/cost/calc";
import { type ClaudeModel, type ClefModel, github } from "@/cost/rates";

/**
 * Which model does what. Swap in "claude-haiku-5-5" for a cheaper reviewer, or
 * "clef-flash" for cheaper scoring.
 */
const models: { reviewer: ClaudeModel; scoring: ClefModel } = {
	reviewer: "claude-sonnet-5-5",
	scoring: "clef",
};

/** The task we set: what to build, constraints, what we look for. */
const task = {
	briefTokens: 1_000,
};

/** The submitted repository, packed into one text. A take-home is small. */
const repository = {
	/** Source and test files, after leaving out lockfiles, generated code and binaries. */
	files: 30,
	/** Per file: ~75 lines of code. */
	tokensPerFile: 1_000,
	/** The file tree and the commit log (messages and dates, no diffs). */
	treeAndCommitsTokens: 1_500,
};

/** The review call. */
const reviewer = {
	/**
	 * How to review code and the review's format. Identical for every candidate of a task,
	 * so cached, together with the brief.
	 */
	instructionsTokens: 3_000,
	/**
	 * Candidates of the same task that share one cache write. The Batch API only caches on
	 * a best-effort basis, so this stays modest.
	 */
	candidatesPerCacheWrite: 10,
	/** The review, which Clef reads in step 3. */
	reviewTokens: 1_500,
	/** The thinking before it writes the review: the whole repository in one pass. */
	thinkingTokens: 3_000,
};

/** Clef scoring the review. */
const scoring = {
	/**
	 * Rubric questions: a score per criterion (correctness, structure, tests, readability,
	 * …) plus yes/no knockouts (solves the task, has tests). Clef takes up to 64.
	 */
	questions: 15,
	tokensPerQuestion: 60,
};

/** Share of calls we send twice: malformed output, timeouts, provider errors. */
const retryOverhead = 0.1;

/**
 * The engine's container time per candidate: download, pack, submit the batch, then
 * collect the result later. It sleeps while the batch runs.
 */
const engine = {
	seconds: 20,
	busyShare: 0.5,
};

// ---------------------------------------------------------------------------------------
// Derived values: nothing to tune below this line, only the parameters above combined.

const repositoryTokens =
	repository.files * repository.tokensPerFile + repository.treeAndCommitsTokens;
const scoringStateTokens = task.briefTokens + reviewer.reviewTokens;

export const assessment: Stage = {
	name: "Assessment review",
	items: [
		fee({
			name: "GitHub API",
			why: "Download the repository as one archive.",
			usdPerUse: github.usdPerRequest,
			unit: "request",
			usesPerCandidate: 1,
		}),
		llm({
			name: "Code review",
			why: "Read the whole repository against the brief and write a review.",
			model: models.reviewer,
			cachedPrefixTokens: reviewer.instructionsTokens + task.briefTokens,
			candidatesPerCacheWrite: reviewer.candidatesPerCacheWrite,
			inputTokens: repositoryTokens,
			outputTokens: reviewer.reviewTokens,
			thinkingTokens: reviewer.thinkingTokens,
			batch: true,
			retryOverhead,
			callsPerCandidate: 1,
		}),
		decide({
			name: "Clef scoring",
			why: "Score the review against the task's rubric.",
			model: models.scoring,
			stateTokens: scoringStateTokens,
			questions: scoring.questions,
			tokensPerQuestion: scoring.tokensPerQuestion,
			retryOverhead,
			requestsPerCandidate: 1,
		}),
		container({
			name: "Engine",
			why: "Download and pack the repository, submit the batch, collect the review.",
			instance: "basic",
			seconds: engine.seconds,
			busyShare: engine.busyShare,
		}),
	],
	pricing: {
		roundUpToEgp: 1,
	},
};
