/**
 * What Haiku reads to summarise the screening interview: what evaluating it found
 * (interview/screening/questions.ts) and what our code measured of it, in words, from the very prompt
 * Clef read (interview/screening/state.ts: the job, the CV, what the analysis found, the plan, the
 * interviewer's notes, then every call's transcript, in order, so a dropped call's are all there).
 *
 * - `screeningSummaryInstructions`, the system prompt: every summary's rules, and the interview's own.
 * - `renderScreeningSummaryMessage`, the message: the prompt Clef read, the measures, then what Clef found.
 */
import { type ClefQuestions, check, prompt, render, section } from "@xhire/common";
import type { ScreeningReport } from "@xhire/db/schemas";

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
export const screeningSummaryInstructions = prompt(
	identity,
	messageRules,
	section({
		title: "The screening interview",
		body: `
			- The sources hold the job, the CV, what the analysis found of the CV, LinkedIn and GitHub,
			  the plan, the interviewer's notes, then every call's transcript, in order.
			- Say what the candidate showed in the interview. The CV and the analysis are background:
			  never summarise them.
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
export const ScreeningSummarySchema = buildSummarySchema({
	whole: check("Does the summary read every call as one interview?"),
	substantive: check(
		"Does the summary say nothing of the candidate's language, accent or grammar, or of who they are?",
	),
});

/** A minute, in ms. */
const MINUTE_MS = 60_000;

/** The message's template: the prompt Clef read, the measures, then what Clef found. */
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
		title: "What the analysis measured of the interview",
		body: `
			- Ended: {reason}.
			- Must questions: {mustDone} of {mustTotal} done.
			- Talked: {talked} minutes.
			- Calls: {callsRead} read, {callsLost} left no transcript.
		`,
		variables: {
			reason: render.string(),
			mustDone: render.number(),
			mustTotal: render.number(),
			/** Whole minutes: 540,000 ms → 9; 570,000 → 9.5 → 10. */
			talked: render.custom((talkedMs: number) => String(Math.round(talkedMs / MINUTE_MS))),
			callsRead: render.number(),
			callsLost: render.number(),
		},
	}),
	section({
		title: "What the analysis found about the interview",
		body: "{findings}",
		variables: { findings: render.array(finding, "(nothing)") },
	}),
);

/** Everything the message is made of. */
export type ScreeningSummarySources = {
	/** The prompt Clef read: the job, the CV, the analysis, the plan, the notes, then every call. */
	clefPrompt: string;
	/** The questions Clef was asked over it. */
	clefQuestions: ClefQuestions;
	/** What Clef answered. */
	clefAnswers: ScreeningReport["answers"];
	/** What our code measured of the interview. */
	measures: ScreeningReport["summary"];
};

/**
 * The message, for this candidate:
 *
 *   renderScreeningSummaryMessage({ clefPrompt, clefQuestions, clefAnswers, measures }) →
 *     # What the analysis read
 *     <sources>
 *     # Job …
 *     </sources>
 *     # What the analysis measured of the interview
 *     - Ended: covered.
 *     - Must questions: 2 of 3 done.
 *     # What the analysis found about the interview
 *     - In the transcript, … how real is the experience they describe …?
 *       Answer: concrete, 80% likely. …
 */
export function renderScreeningSummaryMessage({
	clefPrompt,
	clefQuestions,
	clefAnswers,
	measures,
}: ScreeningSummarySources): string {
	return messageTemplate.render({
		clefPrompt,
		reason: measures.reason,
		mustDone: measures.must.done,
		mustTotal: measures.must.total,
		talked: measures.talkedMs,
		callsRead: measures.transcripts.read,
		callsLost: measures.transcripts.lost,
		findings: listFindings(clefQuestions, clefAnswers),
	});
}
