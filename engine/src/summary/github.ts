/**
 * What Haiku reads to summarise the GitHub: the job, what our code counted of it (github/measures.ts),
 * then what reading it found (github/questions.ts), each finding with what its answer means.
 *
 * - `githubSummaryInstructions`, the system prompt: every summary's rules, and the GitHub's own.
 * - `renderGithubSummaryMessage`, the message: the job, the counts, then what Clef found.
 */
import { type ClefQuestions, check, prompt, render, section } from "@xhire/common";
import type { GithubActivity, GithubReport } from "@xhire/db/schemas";

import { buildJobValues, type JobBrief, jobSection } from "@/shared/job";
import {
	buildSummarySchema,
	finding,
	identity,
	languageRules,
	listFindings,
	messageRules,
	summaryRules,
} from "@/summary/shared";

/** The GitHub's own rules. */
const githubRules = section({
	title: "The GitHub",
	body: `
		- The analysis read closely only the repositories its findings name: judge how the candidate
		  builds software from those alone.
	`,
});

/** "- Contributions over the last year: weekly, 480 on 120 days." */
const activityPeriod = section({
	body: "- Contributions over {period}: {level}, {contributions} on {activeDays} days.",
	variables: {
		period: render.string(),
		level: render.string(),
		contributions: render.number(),
		activeDays: render.number(),
	},
});

/** "- Open source: occasional, 1 of 3 pull requests merged, 2 issues opened." */
const openSourceCounts = section({
	body: "- Open source: {level}, {mergedCount} of {pullRequestCount} pull requests merged, {issueCount} issues opened.",
	variables: {
		level: render.string(),
		mergedCount: render.number(),
		pullRequestCount: render.number(),
		issueCount: render.number(),
	},
});

/**
 * A repository read closely, by its number among them, never its name, which the candidate chose, so
 * no text of theirs reaches Haiku (as Clef's questions number them, github/questions.ts):
 *
 *   ## Repository 1
 *
 *   - 200 of their commits, conventional commits: most.
 *   - How well is the repository tested …?
 *     Answer: thorough, 60% likely. …
 */
const repository = section({
	level: 2,
	title: "Repository {n}",
	body: `
		- {commits} of their commits, conventional commits: {conventional}.
		{findings}
	`,
	variables: {
		n: render.number(),
		commits: render.number(),
		conventional: render.string(),
		findings: render.array(finding, "(nothing)"),
	},
});

/** What our code counted: their contributions, and their work on others' repositories. */
const githubActivity = section({
	title: "What the analysis measured of the GitHub",
	body: `
		{activity}
		{openSource}
	`,
	variables: {
		activity: render.array(activityPeriod, "- Contributions: no calendar to count."),
		openSource: openSourceCounts,
	},
});

/** What Clef found about each repository it read closely, one under the other. */
const repositoryFindings = section({
	title: "What the analysis found about each repository it read closely",
	body: "{repositories}",
	variables: { repositories: render.array(repository, "(none)", "\n\n") },
});

/** What Clef found about their pull requests to others' repositories. */
const pullRequestFindings = section({
	title: "What the analysis found about their pull requests",
	body: "{pullRequestFindings}",
	variables: { pullRequestFindings: render.array(finding, "(nothing)") },
});

/**
 * The system prompt, the same for every candidate, so it is cached:
 *   # The message, # The GitHub, # The summary, # Languages
 */
export const githubSummaryInstructions = prompt(
	identity,
	messageRules,
	githubRules,
	summaryRules,
	languageRules,
);

/**
 * The message:
 *   # Job, # What the analysis measured of the GitHub,
 *   # What the analysis found about each repository it read closely,
 *   # What the analysis found about their pull requests
 */
const githubSummaryMessage = prompt(
	jobSection,
	githubActivity,
	repositoryFindings,
	pullRequestFindings,
);

/** The schema Haiku answers in: every summary's, and the GitHub's own rules. */
export const GithubSummarySchema = buildSummarySchema({
	focused: check(
		"Does the summary judge how the candidate builds software only from the repositories the analysis read closely?",
	),
});

/** Their work on others' repositories, as the GitHub's report keeps it. */
type OpenSource = NonNullable<GithubReport["openSource"]>;

/**
 * A repository the analysis read closely: what our code counted, and what Clef was asked and answered.
 * Not its name, which the candidate chose: the message numbers it instead (`repository`).
 */
export type RepositorySummarySources = {
	/** The candidate's commits there. */
	commits: number;
	/** How many of them follow Conventional Commits. */
	conventional: GithubReport["repositories"][number]["conventional"]["level"];
	/** The questions Clef was asked about it; null when they were not kept. */
	clefQuestions: ClefQuestions | null;
	/** What Clef answered. */
	clefAnswers: GithubReport["repositories"][number]["answers"];
};

/** Everything the message is made of, besides the job. */
export type GithubSummarySources = {
	/** How regularly they contribute, over the year and its last half; null with no calendar. */
	activity: GithubReport["activity"];
	/** Their work on others' repositories, as our code counted it. */
	openSource: Pick<OpenSource, "level" | "mergedCount" | "pullRequestCount" | "issueCount">;
	/** The questions Clef was asked about their pull requests; null with none to judge. */
	pullRequestQuestions: ClefQuestions | null;
	/** What Clef answered about them. */
	pullRequestAnswers: OpenSource["answers"];
	/** Each repository the analysis read closely, in the order its report keeps them. */
	repositories: RepositorySummarySources[];
};

/** A repository as the message lists it: its number from 1, and what it found. */
type NumberedRepository = {
	/** Its number among those read closely, from 1. */
	n: number;
	/** The candidate's commits there. */
	commits: number;
	/** How many of them follow Conventional Commits. */
	conventional: RepositorySummarySources["conventional"];
	/** What Clef found of it, each finding with its answer. */
	findings: ReturnType<typeof listFindings>;
};

/**
 * The repositories read closely, numbered from 1 in the order the report keeps them:
 *   [ledger's, payouts'] → [{ n: 1, … }, { n: 2, … }]
 */
function numberRepositories(repositories: RepositorySummarySources[]): NumberedRepository[] {
	return repositories.map((closelyRead, index) => ({
		n: index + 1,
		commits: closelyRead.commits,
		conventional: closelyRead.conventional,
		findings: listFindings(closelyRead.clefQuestions, closelyRead.clefAnswers),
	}));
}

/** Their contributions over one stretch of the calendar, with the words that name it. */
type ActivityPeriod = GithubActivity & { period: string };

/**
 * Their contributions over each stretch of the calendar; none with no calendar:
 *   { year, halfYear } → [{ period: "the last year", … }, { period: "the last six months", … }]
 */
function listActivityPeriods(activity: GithubSummarySources["activity"]): ActivityPeriod[] {
	if (activity === null) return [];
	return [
		{ period: "the last year", ...activity.year },
		{ period: "the last six months", ...activity.halfYear },
	];
}

/**
 * The message, for this candidate and the job they applied to:
 *
 *   renderGithubSummaryMessage(job, { activity, openSource, … }) →
 *     # Job
 *     The job the candidate applied to. …
 *     # What the analysis measured of the GitHub
 *     - Contributions over the last year: weekly, 480 on 120 days.
 *     # What the analysis found about each repository it read closely
 *     ## Repository 1 …
 *     # What the analysis found about their pull requests
 *     - Pull request 1 (# Their pull requests): what kind of change does it make? …
 */
export function renderGithubSummaryMessage(job: JobBrief, sources: GithubSummarySources): string {
	return githubSummaryMessage.render({
		...buildJobValues(job),
		activity: listActivityPeriods(sources.activity),
		openSource: sources.openSource,
		repositories: numberRepositories(sources.repositories),
		pullRequestFindings: listFindings(sources.pullRequestQuestions, sources.pullRequestAnswers),
	});
}
