/**
 * What Haiku reads to summarise the GitHub: what reading it found (github/questions.ts) and what our
 * code counted of it (github/measures.ts), in words, from the prompts Clef read to pick the repositories
 * (github/state.ts: the job, then each repository with its README's opening) and to judge their pull
 * requests. The repositories' code stays out: too long to read again, and what it showed is in the
 * findings.
 *
 * - `githubSummaryInstructions`, the system prompt: every summary's rules, and the GitHub's own.
 * - `renderGithubSummaryMessage`, the message: the prompts Clef read, the counts, then what Clef found.
 */
import { type ClefQuestions, check, prompt, render, section } from "@xhire/common";
import type { GithubReport } from "@xhire/db/schemas";

import {
	buildSummarySchema,
	finding,
	identity,
	languageRules,
	listFindings,
	messageRules,
	summaryRules,
} from "@/summary/shared";

/** The system prompt: the same for every candidate, so it is cached. */
export const githubSummaryInstructions = prompt(
	identity,
	messageRules,
	section({
		title: "The GitHub",
		body: `
			- The sources list every repository the candidate owns, each with its README's opening, then
			  their pull requests to others' repositories. The analysis read closely only the repositories
			  its findings name: judge how the candidate builds software from those alone.
			- A README is the candidate's own words about their project: report it as theirs, not as fact.
			- Contributions, commits and open source were counted by our code: they are facts.
			- Never repeat a password, key or token the sources show.
		`,
	}),
	summaryRules,
	languageRules,
);

/** The schema Haiku answers in: every summary's, and the GitHub's own rules. */
export const GithubSummarySchema = buildSummarySchema({
	focused: check(
		"Does the summary judge how the candidate builds software only from the repositories the analysis read closely?",
	),
	discreet: check("Does the summary repeat no password, key or token from the sources?"),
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
 *   ## Repository ledger
 *
 *   - 200 of their commits, conventional commits: most.
 *   - How well is the repository tested …?
 *     Answer: thorough, 60% likely. …
 */
const repository = section({
	level: 2,
	title: "Repository {name}",
	body: `
		- {commits} of their commits, conventional commits: {conventional}.
		{findings}
	`,
	variables: {
		name: render.string(),
		commits: render.number(),
		conventional: render.string(),
		findings: render.array(finding, "(nothing)"),
	},
});

/** The message's template: the prompts Clef read, the counts, then what Clef found. */
const messageTemplate = prompt(
	section({
		title: "What the analysis read",
		body: `
			<sources>
			{pickPrompt}

			{pullRequestsPrompt}
			</sources>
		`,
		variables: {
			pickPrompt: render.string(),
			pullRequestsPrompt: render.optionalString("(no pull requests to others' repositories)"),
		},
	}),
	section({
		title: "What the analysis measured of the GitHub",
		body: `
			{activity}
			{openSource}
		`,
		variables: {
			activity: render.array(activityPeriod, "- Contributions: no calendar to count."),
			openSource: openSourceCounts,
		},
	}),
	section({
		title: "What the analysis found about each repository it read closely",
		body: "{repositories}",
		variables: { repositories: render.array(repository, "(none)", "\n\n") },
	}),
	section({
		title: "What the analysis found about their pull requests",
		body: "{pullRequestFindings}",
		variables: { pullRequestFindings: render.array(finding, "(nothing)") },
	}),
);

/** Their work on others' repositories, as the GitHub's report keeps it. */
type OpenSource = NonNullable<GithubReport["openSource"]>;

/** A repository the analysis read closely: what our code counted, and what Clef was asked and answered. */
export type RepositorySummarySources = {
	/** Its name. */
	name: string;
	/** The candidate's commits there. */
	commits: number;
	/** How many of them follow Conventional Commits. */
	conventional: GithubReport["repositories"][number]["conventional"]["level"];
	/** The questions Clef was asked about it; null when they were not kept. */
	clefQuestions: ClefQuestions | null;
	/** What Clef answered. */
	clefAnswers: GithubReport["repositories"][number]["answers"];
};

/** Everything the message is made of. */
export type GithubSummarySources = {
	/** The prompt Clef picked the repositories from: the job, then each with its README's opening. */
	pickPrompt: string;
	/** The prompt Clef judged their pull requests from; null with none to judge. */
	pullRequestsPrompt: string | null;
	/** How regularly they contribute, over the year and its last half; null with no calendar. */
	activity: GithubReport["activity"];
	/** Their work on others' repositories, as our code counted it. */
	openSource: Pick<OpenSource, "level" | "mergedCount" | "pullRequestCount" | "issueCount">;
	/** The questions Clef was asked about their pull requests; null with none to judge. */
	pullRequestQuestions: ClefQuestions | null;
	/** What Clef answered about them. */
	pullRequestAnswers: OpenSource["answers"];
	/** Each repository the analysis read closely. */
	repositories: RepositorySummarySources[];
};

/**
 * Their contributions over each stretch of the calendar; none with no calendar:
 *   { year, halfYear } → [{ period: "the last year", … }, { period: "the last six months", … }]
 */
function listActivityPeriods(activity: GithubSummarySources["activity"]) {
	if (activity === null) return [];
	return [
		{ period: "the last year", ...activity.year },
		{ period: "the last six months", ...activity.halfYear },
	];
}

/**
 * The message, for this candidate:
 *
 *   renderGithubSummaryMessage({ pickPrompt, pullRequestsPrompt, activity, … }) →
 *     # What the analysis read
 *     <sources>
 *     # Job …
 *     # Their pull requests …
 *     </sources>
 *     # What the analysis measured of the GitHub
 *     - Contributions over the last year: weekly, 480 on 120 days.
 *     # What the analysis found about each repository it read closely
 *     ## Repository ledger …
 *     # What the analysis found about their pull requests
 *     - Pull request 1 (# Their pull requests): what kind of change does it make? …
 */
export function renderGithubSummaryMessage(sources: GithubSummarySources): string {
	return messageTemplate.render({
		pickPrompt: sources.pickPrompt,
		pullRequestsPrompt: sources.pullRequestsPrompt,
		activity: listActivityPeriods(sources.activity),
		openSource: sources.openSource,
		repositories: sources.repositories.map((closelyRead) => ({
			name: closelyRead.name,
			commits: closelyRead.commits,
			conventional: closelyRead.conventional,
			findings: listFindings(closelyRead.clefQuestions, closelyRead.clefAnswers),
		})),
		pullRequestFindings: listFindings(sources.pullRequestQuestions, sources.pullRequestAnswers),
	});
}
