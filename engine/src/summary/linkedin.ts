import { check, section } from "@xhire/common";

import {
	SUMMARY_MODEL,
	type Summarizing,
	summaryInstructions,
	summarySchema,
} from "@/summary/shared";

/**
 * The LinkedIn's summary: what reading the LinkedIn found (linkedin/questions.ts, linkedin/flags.ts),
 * in words, from the very text Clef read (linkedin/state.ts: the job, the profile, the CV to compare
 * it with, the recommendations, then their posts and comments).
 */

/** What Sonnet reads about the LinkedIn, beside every summary's rules. */
const stage = section({
	title: "The LinkedIn",
	body: `
		- It is what the candidate says about themselves: report it as theirs, not as fact.
		- The CV is there only to compare the profile with: say where the two agree or differ, never
		  what the CV says on its own.
		- Flags were measured by our code from the profile's own dates and counts: they are facts
		  about the profile.
		- Of the photo, say only how it presents them, never what they look like.
	`,
});

/** The LinkedIn summary's schema: every summary's (shared.ts), its evidence from a part of the text. */
export const LinkedinSummarySchema = summarySchema({
	sources: ["profile", "experience", "education", "recommendations", "activity", "cv"],
	checks: {
		compared: check(
			"Does the summary report the LinkedIn, naming the CV only where the two agree or differ?",
		),
		looks: check(
			"Does the summary say nothing of what the candidate looks like, only how the photo presents them?",
		),
	},
});

/** Writing the LinkedIn's summary, counted under candidate analysis, as the LinkedIn's report is. */
export const linkedinSummary: Summarizing = {
	version: 2,
	instructions: summaryInstructions(stage),
	schema: LinkedinSummarySchema,
	usage: { model: SUMMARY_MODEL, phase: "analysis", task: "summary" },
};
