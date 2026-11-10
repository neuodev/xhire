/**
 * What Haiku reads to summarise the CV: what reading it found (cv/questions.ts), in words, from the
 * very prompt Clef read (cv/state.ts: the job, then the CV, with today's date).
 *
 * - `cvSummaryInstructions`, the system prompt: every summary's rules, and the CV's own.
 * - `renderCvSummaryMessage`, the message: the prompt Clef read, then what it found.
 */
import { check, prompt, render, section } from "@xhire/common";
import type { CvReport } from "@xhire/db/schemas";

import { cvQuestions } from "@/cv/questions";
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
export const cvSummaryInstructions = prompt(
	identity,
	messageRules,
	section({
		title: "The CV",
		body: `
			- A CV is what the candidate says about themselves: report it as theirs, not as fact.
			- Count any period, length or gap from the CV's own dates, up to the date the sources give
			  as today.
		`,
	}),
	summaryRules,
	languageRules,
);

/** The schema Haiku answers in: every summary's, and that its dates are the CV's. */
export const CvSummarySchema = buildSummarySchema({
	dated: check(
		"Is every period, length or gap the summary names one the CV's own dates show, counted up to the date the sources give as today?",
	),
});

/** The message's template: the prompt Clef read, then what it found. */
const messageTemplate = prompt(
	section({
		title: "What the analysis read",
		body: `
			<sources>
			{clefPrompt}
			</sources>
		`,
		variables: { clefPrompt: render.string() },
	}),
	section({
		title: "What the analysis found about the CV",
		body: "{findings}",
		variables: { findings: render.array(finding, "(nothing)") },
	}),
);

/** Everything the message is made of. */
export type CvSummarySources = {
	/** The prompt Clef read: the job, then the CV. */
	clefPrompt: string;
	/** What Clef answered about it. */
	clefAnswers: CvReport["answers"];
};

/**
 * The message, for this candidate:
 *
 *   renderCvSummaryMessage({ clefPrompt, clefAnswers }) →
 *     # What the analysis read
 *     <sources>
 *     # Job …
 *     </sources>
 *     # What the analysis found about the CV
 *     - What seniority does the candidate's recent work show?
 *       Answer: senior, 80% likely. Owns large pieces of work.
 */
export function renderCvSummaryMessage({ clefPrompt, clefAnswers }: CvSummarySources): string {
	return messageTemplate.render({
		clefPrompt,
		findings: listFindings(cvQuestions.render(), clefAnswers),
	});
}
