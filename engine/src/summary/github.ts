import { check, section } from "@xhire/common";

import {
	SUMMARY_MODEL,
	type Summarizing,
	summaryInstructions,
	summarySchema,
} from "@/summary/shared";

/**
 * The GitHub's summary: what reading the GitHub found (github/questions.ts, github/measures.ts), in
 * words, from the text Clef picked the repositories from (github/state.ts: the job, then each
 * repository with the opening of its README). The repositories' code stays out, so a committed
 * secret never reaches the summary.
 */

/** What Sonnet reads about the GitHub, beside every summary's rules. */
const stage = section({
	title: "The GitHub",
	body: `
		- The analysis read closely only the repositories its findings name: judge how the candidate
		  builds software from those alone.
		- A README is the candidate's own words about their project: report it as theirs, not as fact.
		- Activity, commits, files, CI and open source were measured by our code: they are facts
		  about the GitHub.
		- Never repeat a password, key or token a README shows.
	`,
});

/** The GitHub summary's schema: every summary's (shared.ts), its evidence from a repository. */
export const GithubSummarySchema = summarySchema({
	sources: ["repository", "readme"],
	checks: {
		picked: check(
			"Does the summary judge how the candidate builds software only from the repositories the analysis read closely?",
		),
		discreet: check("Does the summary repeat no password, key or token from the sources?"),
	},
});

/** Writing the GitHub's summary, counted under candidate analysis, as the GitHub's report is. */
export const githubSummary: Summarizing = {
	version: 2,
	instructions: summaryInstructions(stage),
	schema: GithubSummarySchema,
	usage: { model: SUMMARY_MODEL, phase: "analysis", task: "summary" },
};
