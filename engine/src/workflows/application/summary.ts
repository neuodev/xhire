/**
 * Writing a stage's summaries for the recruiter, as that stage's summarizing sub-phase. In production a
 * summary's request goes in a batch, answered in minutes to a few hours, which the run waits for with no
 * timer and no worker slot (activities.ts, BATCH). A summary that cannot be written is logged, and the
 * candidate moves on without it.
 */
import { log } from "@temporalio/workflow";
import { type ApplicationId, storage } from "@xhire/common";

import { renderCvSummaryMessage } from "@/summary/cv";
import { SUMMARY_MODEL, type SummaryAnswer } from "@/summary/shared";
import {
	askForCvSummary,
	collectCvSummary,
	loadApplication,
	readCvSummarySources,
	saveSummary,
	storeCvSummaryPrompt,
} from "@/workflows/application/activities";
import { draftAnswer } from "@/workflows/application/drafting";
import type { ApplicationState } from "@/workflows/application/state";

/**
 * The summarizing sub-phase of analysis: writes each source's summary, side by side, then rests where
 * the score said.
 */
export async function summarizeAnalysis(state: ApplicationState): Promise<void> {
	const applicationId = state.applicationId;
	const outcomes = await Promise.allSettled([writeCvSummary(applicationId)]);
	for (const outcome of outcomes)
		if (outcome.status === "rejected")
			log.error("Could not write a summary", { applicationId, error: outcome.reason });
	state.record("analysis-summarized", {});
}

/**
 * Writes the CV's summary, in three steps:
 *
 *   1. read its sources, render the message Haiku reads from them, and keep it in the bucket;
 *   2. draft: ask Haiku, and again with feedback while it breaks a rule (drafting.ts);
 *   3. save it, with Haiku's whole answer beside what it read.
 *
 * Nothing is saved when Clef read no CV, or no answer kept every rule.
 */
async function writeCvSummary(applicationId: ApplicationId): Promise<void> {
	/** Step 1: what Haiku reads, kept before it is sent. */
	const sources = await readCvSummarySources(applicationId);
	if (sources === null) return;
	const message = renderCvSummaryMessage(sources);
	const summaryKeys = storage.applications.analysis.prompts.summary.cv;
	const promptKey = summaryKeys.prompt(applicationId);
	const schemaKey = summaryKeys.schema(applicationId);
	await storeCvSummaryPrompt({ promptKey, schemaKey, message });

	/** Step 2: the answer, or null once no attempt kept every rule. */
	const applicant = await loadApplication(applicationId);
	const answer = await draftAnswer<SummaryAnswer>({
		applicant,
		prompt: promptKey,
		usage: { model: SUMMARY_MODEL, phase: "analysis", task: "cv-summary" },
		ask: ({ number: attempt, feedback }) =>
			askForCvSummary({
				applicationId,
				message,
				feedback,
				requestKey: summaryKeys.attempt(applicationId, attempt),
			}),
		collect: collectCvSummary,
	});
	if (answer === null) return;

	/** Step 3: saved on the workflow's clock, which replays the same. */
	await saveSummary({
		applicationId,
		subject: "cv",
		answer,
		answerKey: summaryKeys.answer(applicationId),
		createdAt: Date.now(),
	});
}
