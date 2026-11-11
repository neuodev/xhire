/**
 * What Haiku reads to summarise the technical interview: what evaluating each half found
 * (interview/technical/questions.ts) and what our code measured of the interview, in words, from the very
 * prompts Clef read (interview/technical/state.ts), one per half:
 *
 * - the assessment review: the job, the assessment's instructions, the plan, the notes, then that half's
 *   transcript;
 * - the DSA question: the job, the question, its reference solution, the candidate's solutions, the notes,
 *   then that half's transcript.
 *
 * Each holds every call's transcript of its half, in order, so a dropped call's are all there. The
 * evaluation names the halves `review` and `coding` in what it keeps; the summary reads them as
 * `assessmentReview` and `dsaQuestion`.
 *
 * - `technicalSummaryInstructions`, the system prompt: every summary's rules, and the interview's own.
 * - `renderTechnicalSummaryMessage`, the message: each prompt Clef read, the measures, then what Clef
 *   found of each half.
 */
import { check, prompt, render, section } from "@xhire/common";
import type { TechnicalReport } from "@xhire/db/schemas";

import type { ClefRequest } from "@/shared/judge";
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

/** The system prompt: the same for every candidate, so it is cached. */
export const technicalSummaryInstructions = prompt(
	identity,
	messageRules,
	section({
		title: "The technical interview",
		body: `
			- The interview has two halves, each read on its own: the review of the candidate's
			  assessment, then a DSA question.
			- The assessment review's sources hold the job, the assessment's instructions, the plan with
			  what each question's lines really do, the interviewer's notes, then that half's transcript.
			- The DSA question's sources hold the job, the question, its reference solution, the
			  candidate's solutions, the interviewer's notes, then that half's transcript.
			- Say what the candidate showed in each half. The job, the assessment, the plan and the
			  reference solution are background: never summarise them.
			- A half the analysis read nothing of was not reached, or nothing was said in it: never guess
			  how the candidate would have done.
			- A candidate who left and joined again has several calls: read them as one interview.
			- The transcript is speech-to-text of Egyptian Arabic mixed with English: judge only the
			  substance, never language, accent, grammar, or a word that reads as a transcription error.
			- The notes point at moments; they are not evidence.
			- Never judge who the candidate is.
		`,
	}),
	summaryRules,
	languageRules,
);

/** The schema Haiku answers in: every summary's, and the interview's own rules. */
export const TechnicalSummarySchema = buildSummarySchema({
	whole: check("Does the summary read every call as one interview?"),
	substantive: check(
		"Does the summary say nothing of the candidate's language, accent or grammar, or of who they are?",
	),
	unguessed: check("Does the summary judge only the halves the analysis read?"),
});

/** What the analysis read of a half it was not asked about. */
const NOT_READ = "(nothing: the call never reached this half, or nothing was said in it)";

/** The message's template: each prompt Clef read, the measures, then what Clef found of each half. */
const messageTemplate = prompt(
	section({
		title: "What the analysis read of the assessment review",
		body: `
			<sources>
			{assessmentReviewPrompt}
			</sources>
		`,
		variables: { assessmentReviewPrompt: render.optionalString(NOT_READ) },
	}),
	section({
		title: "What the analysis read of the DSA question",
		body: `
			<sources>
			{dsaQuestionPrompt}
			</sources>
		`,
		variables: { dsaQuestionPrompt: render.optionalString(NOT_READ) },
	}),
	section({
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
	}),
	section({
		title: "What the analysis found about the assessment review",
		body: "{assessmentReviewFindings}",
		variables: { assessmentReviewFindings: render.array(finding, "(nothing)") },
	}),
	section({
		title: "What the analysis found about the DSA question",
		body: "{dsaQuestionFindings}",
		variables: { dsaQuestionFindings: render.array(finding, "(nothing)") },
	}),
);

/** Everything the message is made of. */
export type TechnicalSummarySources = {
	/** What Clef read and was asked about the assessment review; both null when it was not asked. */
	assessmentReview: ClefRequest;
	/** What Clef read and was asked about the DSA question; both null when it was not asked. */
	dsaQuestion: ClefRequest;
	/** What Clef answered about both halves, whose questions' ids never meet. */
	clefAnswers: TechnicalReport["answers"];
	/** What our code measured of the interview. */
	measures: TechnicalReport["summary"];
};

/**
 * The message, for this candidate:
 *
 *   renderTechnicalSummaryMessage({ assessmentReview, dsaQuestion, clefAnswers, measures }) →
 *     # What the analysis read of the assessment review
 *     <sources>
 *     # Job …
 *     </sources>
 *     # What the analysis read of the DSA question
 *     <sources>
 *     (nothing: the call never reached this half, or nothing was said in it)
 *     </sources>
 *     # What the analysis measured of the interview
 *     - Ended: out-of-time.
 *     - Moved on to the DSA question: no.
 *     # What the analysis found about the assessment review
 *     - Does the candidate understand what the lines really do?
 *       Answer: accurate, 75% likely. …
 *     # What the analysis found about the DSA question
 *     (nothing)
 */
export function renderTechnicalSummaryMessage({
	assessmentReview,
	dsaQuestion,
	clefAnswers,
	measures,
}: TechnicalSummarySources): string {
	return messageTemplate.render({
		assessmentReviewPrompt: assessmentReview.clefPrompt,
		dsaQuestionPrompt: dsaQuestion.clefPrompt,
		reason: measures.reason,
		mustDone: measures.must.done,
		mustTotal: measures.must.total,
		handover: measures.handover,
		talked: measures.talkedMs,
		callsRead: measures.transcripts.read,
		callsLost: measures.transcripts.lost,
		assessmentReviewFindings: listFindings(assessmentReview.clefQuestions, clefAnswers),
		dsaQuestionFindings: listFindings(dsaQuestion.clefQuestions, clefAnswers),
	});
}
