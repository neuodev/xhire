/**
 * What Haiku reads to summarise the CV: the job, then what reading the CV found (cv/questions.ts), each
 * finding with what its answer means.
 *
 * - `cvSummaryInstructions`, the system prompt: every summary's rules, and the CV's own.
 * - `renderCvSummaryMessage`, the message: the job, then what Clef found.
 */
import { prompt, render, section } from "@xhire/common";
import type { CvReport } from "@xhire/db/schemas";

import { cvQuestions } from "@/cv/questions";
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

/** The system prompt: the same for every candidate, so it is cached. */
export const cvSummaryInstructions = prompt(
	identity,
	messageRules,
	section({
		title: "The CV",
		body: "- A CV is what the candidate says about themselves: report it as theirs, not as fact.",
	}),
	summaryRules,
	languageRules,
);

/** The schema Haiku answers in: every summary's. */
export const CvSummarySchema = buildSummarySchema({});

/** The message's template: the job, then what Clef found. */
const messageTemplate = prompt(
	jobSection,
	section({
		title: "What the analysis found about the CV",
		body: "{findings}",
		variables: { findings: render.array(finding, "(nothing)") },
	}),
);

/** Everything the message is made of, besides the job. */
export type CvSummarySources = {
	/** What Clef answered about the CV. */
	clefAnswers: CvReport["answers"];
};

/**
 * The message, for this candidate and the job they applied to:
 *
 *   renderCvSummaryMessage(job, { clefAnswers }) →
 *     # Job
 *     The job the candidate applied to. …
 *     # What the analysis found about the CV
 *     - What seniority does the candidate's recent work show?
 *       Answer: senior, 80% likely. Owns large pieces of work.
 */
export function renderCvSummaryMessage(job: JobBrief, { clefAnswers }: CvSummarySources): string {
	return messageTemplate.render({
		...buildJobValues(job),
		findings: listFindings(cvQuestions.render(), clefAnswers),
	});
}
