/**
 * Stage 1: analysis. We read a candidate's CV, LinkedIn and, for tech roles, GitHub, and
 * score them against the job. Nothing here needs Arabic: every candidate writes in
 * English.
 *
 * How it runs, per candidate:
 *   1. Clean up the CV and the LinkedIn profile into plain text: no PDF, no layout, no
 *      boilerplate. Our own code, so free apart from engine time.
 *   Steps 2–4 run only for candidates to tech roles, the only ones with a GitHub to read.
 *   2. Clef picks the repositories worth reading: it sees a one-paragraph summary of each
 *      public repository and answers "is this relevant to the job?" for each. We keep the
 *      top `maxReposReviewed`.
 *   3. For each kept repository, Clef picks the files worth reading: it sees the file tree
 *      and answers "is this file relevant?" for each. We keep the top `filesReadPerRepo`.
 *   4. For each kept repository, one Claude call reads those files and writes a digest:
 *      what it does, how well it is built, what it says about the candidate. Nobody waits
 *      on it, so it goes through the Batch API at half price. This is the only place we
 *      use Claude.
 *   5. Clef reads the CV, LinkedIn and any digests against the job and answers the rubric's
 *      questions (scores, yes/no knockouts).
 *
 * Every number below is an assumption: edit it here, and the simulator at
 * /dev/pricing recomputes. Token counts are in tokens (~0.75 English words each).
 */

import { container, decide, fee, llm, type Stage } from "@/cost/calc";
import { techShare } from "@/cost/market";
import { type ClaudeModel, type ClefModel, github, linkedin } from "@/cost/rates";

/**
 * Which model does what. Swap in "claude-haiku-5-5" for a cheaper reviewer, or
 * "clef-flash" for cheaper Clef steps.
 */
const models: { selection: ClefModel; repoReview: ClaudeModel; scoring: ClefModel } = {
	selection: "clef",
	repoReview: "claude-sonnet-5-5",
	scoring: "clef",
};

/** The job: its description and what we look for. */
const job = {
	descriptionTokens: 1_500,
};

/**
 * The candidate's material after our cleanup. Every candidate gives us a CV and a
 * LinkedIn; candidates to tech roles also give us a GitHub.
 */
const material = {
	/** Pages in a typical CV. */
	cvPages: 2,
	/** Tokens per CV page as plain text: ~450 words. */
	tokensPerCvPage: 600,
	/** A LinkedIn profile as plain text: headline, experience, education, skills. */
	linkedinProfileTokens: 1_200,
};

/** A tech candidate's GitHub. */
const repos = {
	/**
	 * Public repositories they own, forks left out. Clef asks one question per repository,
	 * so at most 64.
	 */
	listed: 20,
	/**
	 * One repository's summary: name, description, languages, stars, last push, the opening
	 * lines of its README.
	 */
	summaryTokens: 150,
	/**
	 * The most repositories we read. Assumes every candidate has this many worth reading,
	 * so the estimate is the most analysis can cost.
	 */
	maxReposReviewed: 5,
};

/** One kept repository. */
const repo = {
	/** Its full README. */
	readmeTokens: 800,
	/** Its last 30 commit messages and dates. */
	commitsTokens: 500,
	/**
	 * Source files in its tree, after leaving out lockfiles, generated code and binaries.
	 * Clef asks one question per file, so at most 64.
	 */
	filesInTree: 50,
	/** One file path in the tree. */
	tokensPerPath: 15,
	/** Files Claude reads. */
	filesReadPerRepo: 8,
	/** One file: ~75 lines of code, long files cut. */
	tokensPerFile: 1_000,
};

/** Clef's questions. */
const questions = {
	/** "Is <repository> relevant to this job?" with its summary already in the state. */
	tokensPerRepoQuestion: 30,
	/** "Does <path> show the candidate's own skill for this job?" */
	tokensPerFileQuestion: 30,
	/** Rubric questions: a score per criterion plus yes/no knockouts. At most 64. */
	rubric: 12,
	/**
	 * One rubric question with its scale, e.g. "Years of backend experience, 1 to 5, where
	 * 1 is …".
	 */
	tokensPerRubricQuestion: 60,
};

/** The Claude call per repository. */
const repoReview = {
	/**
	 * How to read a repository and the digest's format. Identical for every repository
	 * and candidate of a job, so cached, together with the job.
	 */
	instructionsTokens: 2_000,
	/**
	 * Calls that share one cache write. The Batch API only caches on a best-effort basis,
	 * so this stays modest.
	 */
	callsPerCacheWrite: 10,
	/** The digest, which Clef reads in step 5. */
	digestTokens: 600,
	/** The thinking before it writes the digest. */
	thinkingTokens: 1_000,
};

/** Share of calls we send twice: malformed output, timeouts, provider errors. */
const retryOverhead = 0.1;

/**
 * The engine's container time per candidate: clean up, call Clef, submit the batch, then
 * collect the digests later. It sleeps while the batch runs.
 */
const engine = {
	seconds: 40,
	busyShare: 0.5,
};

// ---------------------------------------------------------------------------------------
// Derived values: nothing to tune below this line, only the parameters above combined.

/** Candidates to tech roles: the share of jobs that are tech, from market.ts. */
const withGithub = techShare;
const reposReviewed = Math.min(repos.maxReposReviewed, repos.listed);
const cvTokens = material.cvPages * material.tokensPerCvPage;
const treeTokens = repo.filesInTree * repo.tokensPerPath;

/** Step 2 reads every repository's summary; step 3 reads one repository's tree. */
const repoSelectionState = job.descriptionTokens + repos.listed * repos.summaryTokens;
/** Step 3 reads one repository's tree. */
const fileSelectionState =
	job.descriptionTokens + repos.summaryTokens + repo.readmeTokens + treeTokens;
/** Step 4 reads everything about one repository, plus the files Clef picked. */
const repoReviewInput =
	repos.summaryTokens +
	repo.readmeTokens +
	repo.commitsTokens +
	treeTokens +
	repo.filesReadPerRepo * repo.tokensPerFile;
/**
 * Step 5 reads the whole candidate: on average, a tech candidate's digests weighed by how
 * many candidates are tech.
 */
const scoringState =
	job.descriptionTokens +
	cvTokens +
	material.linkedinProfileTokens +
	withGithub * reposReviewed * repoReview.digestTokens;

/**
 * For a tech candidate: list the repositories, open each README, then per kept
 * repository: tree, commits, files.
 */
const githubRequests = 1 + repos.listed + reposReviewed * (2 + repo.filesReadPerRepo);

/** The analysis stage, as the simulator at /dev/pricing prices it, per candidate. */
export const analysis: Stage = {
	name: "Analysis",
	items: [
		fee({
			name: "LinkedIn profile",
			why: "Buy the public profile from a data provider.",
			usdPerUse: linkedin.usdPerProfile,
			unit: "profile",
			usesPerCandidate: 1,
		}),
		fee({
			name: "GitHub API",
			why: "List repositories, read READMEs, trees, commits and files.",
			usdPerUse: github.usdPerRequest,
			unit: "request",
			usesPerCandidate: withGithub * githubRequests,
		}),
		decide({
			name: "Clef: pick repos",
			why: "Pick the repositories most relevant to the job.",
			model: models.selection,
			stateTokens: repoSelectionState,
			questions: repos.listed,
			tokensPerQuestion: questions.tokensPerRepoQuestion,
			retryOverhead,
			requestsPerCandidate: withGithub,
		}),
		decide({
			name: "Clef: pick files",
			why: "Pick the files worth reading in each kept repository.",
			model: models.selection,
			stateTokens: fileSelectionState,
			questions: repo.filesInTree,
			tokensPerQuestion: questions.tokensPerFileQuestion,
			retryOverhead,
			requestsPerCandidate: withGithub * reposReviewed,
		}),
		llm({
			name: "Repo digest",
			why: "Read a kept repository's picked files and write a digest of it.",
			model: models.repoReview,
			cachedPrefixTokens: repoReview.instructionsTokens + job.descriptionTokens,
			candidatesPerCacheWrite: repoReview.callsPerCacheWrite,
			inputTokens: repoReviewInput,
			outputTokens: repoReview.digestTokens,
			thinkingTokens: repoReview.thinkingTokens,
			batch: true,
			retryOverhead,
			callsPerCandidate: withGithub * reposReviewed,
		}),
		decide({
			name: "Clef scoring",
			why: "Score the CV, LinkedIn and any repo digests against the job's rubric.",
			model: models.scoring,
			stateTokens: scoringState,
			questions: questions.rubric,
			tokensPerQuestion: questions.tokensPerRubricQuestion,
			retryOverhead,
			requestsPerCandidate: 1,
		}),
		container({
			name: "Engine",
			why: "Clean up the CV and profile, and run the analysis workflow.",
			instance: "basic",
			seconds: engine.seconds,
			busyShare: engine.busyShare,
		}),
	],
	pricing: {
		roundUpToEgp: 1,
	},
};
