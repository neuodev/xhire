/**
 * What Haiku reads to summarise the technical interview: the job, what our code measured of the
 * interview, then what evaluating each half found (interview/technical/questions.ts), each finding with
 * what its answer means. Clef read every call's transcript of each half, in order, so its findings cover
 * a dropped call's.
 *
 * The evaluation names the halves `review` and `coding` in what it keeps; the summary reads them as
 * `assessmentReview` and `dsaQuestion`.
 *
 * - `technicalSummaryInstructions`, the system prompt: every summary's rules, and the interview's own.
 * - `renderTechnicalSummaryMessage`, the message: the job, the measures, then what Clef found of each half.
 */
import { type ClefQuestions, check, prompt, render, section } from "@xhire/common";
import type { TechnicalReport } from "@xhire/db/schemas";

import { buildJobValues, type JobBrief, jobSection } from "@/shared/job";
import {
	buildSummarySchema,
	finding,
	identity,
	languageRules,
	listFindings,
	messageRules,
	minutes,
	summaryRules,
} from "@/summary/shared";

/** The technical interview's own rules. */
const technicalRules = section({
	title: "The technical interview",
	body: `
		- The interview has two halves, each judged on its own: the review of the candidate's
		  assessment, then a DSA question.
		- Say what the candidate showed in each half, never how they speak or who they are.
		- A half with no findings was not reached, or nothing was said in it: never guess how the
		  candidate would have done.
		- Where the interview ended early, or a call left no transcript, say the findings cover only
		  what was said.
	`,
});

/** What our code measured of the interview. */
const technicalStats = section({
	title: "What the analysis measured of the interview",
	body: `
		- Ended: {reason}.
		- Must questions: {mustDone} of {mustTotal} done.
		- Moved on to the DSA question: {handover}.
		- Talked: {talked} minutes.
		- Calls: {callsRead} read, {callsLost} left no transcript.
	`,
	variables: {
		reason: render.string(),
		mustDone: render.number(),
		mustTotal: render.number(),
		handover: render.boolean("yes", "no"),
		talked: minutes,
		callsRead: render.number(),
		callsLost: render.number(),
	},
});

/** What Clef found about the assessment review. */
const assessmentReviewFindings = section({
	title: "What the analysis found about the assessment review",
	body: "{assessmentReviewFindings}",
	variables: { assessmentReviewFindings: render.array(finding, "(nothing)") },
});

/** What Clef found about the DSA question. */
const dsaQuestionFindings = section({
	title: "What the analysis found about the DSA question",
	body: "{dsaQuestionFindings}",
	variables: { dsaQuestionFindings: render.array(finding, "(nothing)") },
});

/**
 * The system prompt, the same for every candidate, so it is cached:
 *   # The message, # The technical interview, # The summary, # Languages
 */
export const technicalSummaryInstructions = prompt(
	identity,
	messageRules,
	technicalRules,
	summaryRules,
	languageRules,
);

/**
 * The message:
 *   # Job, # What the analysis measured of the interview,
 *   # What the analysis found about the assessment review,
 *   # What the analysis found about the DSA question
 */
const technicalSummaryMessage = prompt(
	jobSection,
	technicalStats,
	assessmentReviewFindings,
	dsaQuestionFindings,
);

/** The schema Haiku answers in: every summary's, and the interview's own rules. */
export const TechnicalSummarySchema = buildSummarySchema({
	substantive: check(
		"Does the summary say nothing of the candidate's language, accent or grammar, or of who they are?",
	),
	unguessed: check("Does the summary judge only the halves the analysis has findings for?"),
	scoped: check(
		"Where the measures show the interview ended early or a call left no transcript, does the summary say the findings cover only what was said?",
	),
});

/** Everything the message is made of, besides the job. */
export type TechnicalSummarySources = {
	/** The questions Clef was asked about each half; null for a half it was not asked about. */
	clefQuestions: {
		/** About the assessment review. */
		assessmentReview: ClefQuestions | null;
		/** About the DSA question. */
		dsaQuestion: ClefQuestions | null;
	};
	/** What Clef answered about both halves, whose questions' ids never meet. */
	clefAnswers: TechnicalReport["answers"];
	/** What our code measured of the interview. */
	measures: TechnicalReport["summary"];
};

/**
 * The message, for this candidate and the job they applied to:
 *
 *   renderTechnicalSummaryMessage(job, { clefQuestions, clefAnswers, measures }) →
 *     # Job
 *     The job the candidate applied to. …
 *     # What the analysis measured of the interview
 *     - Ended: out-of-time.
 *     - Moved on to the DSA question: no.
 *     # What the analysis found about the assessment review
 *     - In the transcript (# Transcript), … how well does what they say match what the lines really do?
 *       Answer: accurate, 75% likely. …
 *     # What the analysis found about the DSA question
 *     (nothing)
 */
export function renderTechnicalSummaryMessage(
	job: JobBrief,
	{ clefQuestions, clefAnswers, measures }: TechnicalSummarySources,
): string {
	return technicalSummaryMessage.render({
		...buildJobValues(job),
		reason: measures.reason,
		mustDone: measures.must.done,
		mustTotal: measures.must.total,
		handover: measures.handover,
		talked: measures.talkedMs,
		callsRead: measures.transcripts.read,
		callsLost: measures.transcripts.lost,
		assessmentReviewFindings: listFindings(clefQuestions.assessmentReview, clefAnswers),
		dsaQuestionFindings: listFindings(clefQuestions.dsaQuestion, clefAnswers),
	});
}
