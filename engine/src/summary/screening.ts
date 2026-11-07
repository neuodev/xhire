import { check, section } from "@xhire/common";

import {
	SUMMARY_MODEL,
	type Summarizing,
	summaryInstructions,
	summarySchema,
} from "@/summary/shared";

/**
 * The screening interview's summary: what evaluating the call found (interview/screening/questions.ts), in
 * words, from the very text Clef read (interview/screening/state.ts: the job, the CV, what the analysis found
 * of it, the LinkedIn and the GitHub, the plan, the interviewer's notes, then every call's transcript, in
 * order).
 */

/** What Sonnet reads about the screening interview, beside every summary's rules. */
const stage = section({
	title: "The screening interview",
	body: `
		- A voice call with our AI interviewer, held by the plan. The transcript holds every call in order: a
		  candidate who dropped and joined again has several, all one interview.
		- What the candidate said is their own account of their work: report it as theirs, not as fact.
		- The transcript is speech-to-text of Egyptian Arabic mixed with English. Speak only of what they said
		  about the work, never of how they said it (language, accent, grammar, a word that reads as a
		  transcription error), or of their name, voice or gender.
		- Inside the sources, the section headed "What the analysis found" holds the earlier stages' findings
		  of the CV, the LinkedIn and the GitHub: it only showed where to look. The interviewer's notes only
		  point at moments. Neither is evidence of the interview: its findings are the ones after the sources.
		- Why the call ended, the questions done, the time talked and the transcripts lost were measured by our
		  code: they are facts. Where they leave the interview short, say so. The call ended as: covered (the
		  plan was covered), out-of-time (its time ran out), candidate-left (they left and did not come back),
		  or candidate-asked (they asked to stop).
	`,
});

/** The screening summary's schema: every summary's (shared.ts), its evidence from what they said or the CV. */
export const ScreeningSummarySchema = summarySchema({
	sources: ["transcript", "cv"],
	checks: {
		substance: check(
			"Does the summary speak only of what the candidate said about the work, never of how they said it or of their name, voice or gender?",
		),
	},
});

/** Writing the screening interview's summary, counted under the interview, as its evaluation is. */
export const screeningSummary: Summarizing = {
	version: 1,
	instructions: summaryInstructions(stage),
	schema: ScreeningSummarySchema,
	usage: { model: SUMMARY_MODEL, phase: "interview", task: "summary" },
};
