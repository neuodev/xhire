import { check, section } from "@xhire/common";

import {
	SUMMARY_MODEL,
	type Summarizing,
	summaryInstructions,
	summarySchema,
} from "@/summary/shared";

/**
 * The CV's summary: what reading the CV found (cv/questions.ts), in words, from the very text Clef
 * read (cv/state.ts: the job, then the CV).
 */

/** What Sonnet reads about the CV, beside every summary's rules. */
const stage = section({
	title: "The CV",
	body: `
		- It is what the candidate says about themselves: report it as theirs, not as fact.
	`,
});

/** The CV summary's schema: every summary's (shared.ts), its evidence from a part of the CV. */
export const CvSummarySchema = summarySchema({
	sources: ["experience", "education", "projects", "skills", "other"],
	checks: {
		dated: check(
			"Is every period, length or gap the summary names one the CV's own dates show, counted up to today's date?",
		),
	},
});

/** Writing the CV's summary, counted under candidate analysis, as the CV's report is. */
export const cvSummary: Summarizing = {
	version: 4,
	instructions: summaryInstructions(stage),
	schema: CvSummarySchema,
	usage: { model: SUMMARY_MODEL, phase: "analysis", task: "summary" },
};
