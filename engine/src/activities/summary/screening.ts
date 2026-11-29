/**
 * The screening summary's activities, each one step of writing it (workflows/application/summary.ts),
 * and each safe to retry:
 *
 *   readScreeningSummarySources → (the workflow renders the message) → storeSummaryPrompt
 *     → askForScreeningSummary ─┬─ answered (development)
 *                               └─ batched → collectScreeningSummary
 *     → saveSummary
 */
import { type ApplicationId, type ClaudeBatchId, storage } from "@xhire/common";
import { models } from "@xhire/db/node";
import type { SummaryAsking } from "@/activities/summary";
import { buildOutputFormat, collectBatchAnswer } from "@/clients/anthropic";
import { putJson } from "@/clients/r2";
import { storeRequestAndAsk } from "@/shared/ask";
import type { Asked, CheckedAnswer } from "@/shared/attempts";
import { readClefQuestions } from "@/shared/judge";
import { buildSummaryRequest, readSummaryAnswer } from "@/summary/request";
import {
	ScreeningSummarySchema,
	type ScreeningSummarySources,
	screeningSummaryInstructions,
} from "@/summary/screening";
import type { SummaryAnswer } from "@/summary/shared";

/**
 * What the screening interview's summary is written from: the questions Clef was asked and what it
 * answered, and what our code measured. Null when Clef read no interview: not evaluated, or skipped with
 * nothing said to read. Reads only.
 */
export async function readScreeningSummarySources(
	applicationId: ApplicationId,
): Promise<ScreeningSummarySources | null> {
	/** A skipped evaluation asked Clef nothing. */
	const screeningReport = await models.interviews.screeningReport(applicationId);
	if (screeningReport === null || screeningReport.skipped !== null) return null;

	const clefQuestions = await readClefQuestions(
		storage.applications.interviews.screening.prompts.evaluation.questions(applicationId),
	);
	if (clefQuestions === null) return null;
	return {
		clefQuestions,
		clefAnswers: screeningReport.answers,
		measures: screeningReport.summary,
	};
}

/**
 * Asks Haiku for the screening interview's summary, as config.anthropic's mode says
 * (clients/anthropic.ts): in development the answer comes back read and checked; in production the
 * request goes in a batch, which collectScreeningSummary collects. The schema it answers in, and the
 * whole request, are kept before it is sent.
 */
export async function askForScreeningSummary({
	applicationId,
	message,
	feedback,
	requestKey,
	schemaKey,
}: SummaryAsking): Promise<Asked<SummaryAnswer>> {
	const request = buildSummaryRequest({
		instructions: screeningSummaryInstructions,
		schema: ScreeningSummarySchema,
		message,
		feedback,
	});
	await putJson({ key: schemaKey, value: buildOutputFormat(ScreeningSummarySchema).schema });
	return await storeRequestAndAsk({
		id: applicationId,
		request,
		requestKey,
		check: (reply) => readSummaryAnswer(reply, ScreeningSummarySchema),
	});
}

/**
 * The batched answer, read and checked, once its batch has ended. Throws the retryable BatchPending
 * while the batch runs: the activity's retry policy is the poll.
 */
export async function collectScreeningSummary(
	batchId: ClaudeBatchId,
): Promise<CheckedAnswer<SummaryAnswer>> {
	return readSummaryAnswer(await collectBatchAnswer(batchId), ScreeningSummarySchema);
}
