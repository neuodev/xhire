/**
 * What Haiku reads to summarise the screening interview: the job, what our code measured of the
 * interview, then what evaluating it found (interview/screening/questions.ts), each finding with what
 * its answer means. Clef read every call's transcript, in order, so its findings cover a dropped call's.
 *
 * - `screeningSummaryInstructions`, the system prompt: every summary's rules, and the interview's own.
 * - `renderScreeningSummaryMessage`, the message: the job, the measures, then what Clef found.
 */
import { type ClefQuestions, check, prompt, render, section } from "@xhire/common";
import type { ScreeningReport } from "@xhire/db/schemas";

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

/** The screening interview's own rules. */
const screeningRules = section({
	title: "The screening interview",
	body: `
		- Say what the candidate showed in the interview, never how they speak or who they are.
		- Where the interview ended early, or a call left no transcript, say the findings cover only
		  what was said.
	`,
});

/** What our code measured of the interview. */
const screeningStats = section({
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
		talked: minutes,
		callsRead: render.number(),
		callsLost: render.number(),
	},
});

/** What Clef found about the interview, each finding with what its answer means. */
const screeningFindings = section({
	title: "What the analysis found about the interview",
	body: "{findings}",
	variables: { findings: render.array(finding, "(nothing)") },
});

/**
 * The system prompt, the same for every candidate, so it is cached:
 *   # The message, # The screening interview, # The summary, # Languages
 */
export const screeningSummaryInstructions = prompt(
	identity,
	messageRules,
	screeningRules,
	summaryRules,
	languageRules,
);

/**
 * The message:
 *   # Job, # What the analysis measured of the interview, # What the analysis found about the interview
 */
const screeningSummaryMessage = prompt(jobSection, screeningStats, screeningFindings);

/** The schema Haiku answers in: every summary's, and the interview's own rules. */
export const ScreeningSummarySchema = buildSummarySchema({
	substantive: check(
		"Does the summary say nothing of the candidate's language, accent or grammar, or of who they are?",
	),
	scoped: check(
		"Where the measures show the interview ended early or a call left no transcript, does the summary say the findings cover only what was said?",
	),
});

/** Everything the message is made of, besides the job. */
export type ScreeningSummarySources = {
	/** The questions Clef was asked about the interview. */
	clefQuestions: ClefQuestions;
	/** What Clef answered. */
	clefAnswers: ScreeningReport["answers"];
	/** What our code measured of the interview. */
	measures: ScreeningReport["summary"];
};

/**
 * The message, for this candidate and the job they applied to:
 *
 *   renderScreeningSummaryMessage(job, { clefQuestions, clefAnswers, measures }) →
 *     # Job
 *     The job the candidate applied to. …
 *     # What the analysis measured of the interview
 *     - Ended: covered.
 *     - Must questions: 2 of 3 done.
 *     # What the analysis found about the interview
 *     - In the transcript (# Transcript), … how real is the experience they describe …?
 *       Answer: concrete, 80% likely. …
 */
export function renderScreeningSummaryMessage(
	job: JobBrief,
	{ clefQuestions, clefAnswers, measures }: ScreeningSummarySources,
): string {
	return screeningSummaryMessage.render({
		...buildJobValues(job),
		reason: measures.reason,
		mustDone: measures.must.done,
		mustTotal: measures.must.total,
		talked: measures.talkedMs,
		callsRead: measures.transcripts.read,
		callsLost: measures.transcripts.lost,
		findings: listFindings(clefQuestions, clefAnswers),
	});
}
