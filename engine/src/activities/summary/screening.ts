/**
 * The screening summary's activities, each one step of writing it (workflows/application/summary.ts),
 * and each safe to retry:
 *
 *   readScreeningSummarySources → (the workflow renders the message) → storeScreeningSummaryPrompt
 *     → askForScreeningSummary ─┬─ answered (development)
 *                               └─ batched → collectScreeningSummary
 *     → saveSummary
 */
import { type ApplicationId, storage } from "@xhire/common";
import { models } from "@xhire/db/node";

import { outputFormat, received } from "@/clients/anthropic";
import { putJson, putText, readR2File } from "@/clients/r2";
import { storeRequestAndAsk } from "@/shared/ask";
import type { Asked, CheckedAnswer, Feedback } from "@/shared/attempts";
import { readClefQuestions } from "@/shared/judge";
import { buildSummaryRequest, readSummaryAnswer } from "@/summary/request";
import {
	ScreeningSummarySchema,
	type ScreeningSummarySources,
	screeningSummaryInstructions,
} from "@/summary/screening";
import type { SummaryAnswer } from "@/summary/shared";

/**
 * What the screening interview's summary is written from: the prompt Clef read, the questions it was
 * asked and what it answered, and what our code measured. Null when Clef read no interview: not
 * evaluated, or skipped with nothing said to read. Reads only.
 */
export async function readScreeningSummarySources(
	applicationId: ApplicationId,
): Promise<ScreeningSummarySources | null> {
	/** A skipped evaluation sent Clef nothing. */
	const screeningReport = await models.interviews.screeningReport(applicationId);
	if (screeningReport === null) return null;
	const clefPromptKey = screeningReport.prompt;
	if (clefPromptKey === null) return null;

	const evaluationFiles = storage.applications.interviews.screening.prompts.evaluation;
	const [clefPrompt, clefQuestions] = await Promise.all([
		readR2File(clefPromptKey),
		readClefQuestions(evaluationFiles.questions(applicationId)),
	]);
	if (clefPrompt === null || clefQuestions === null) return null;
	return {
		clefPrompt,
		clefQuestions,
		clefAnswers: screeningReport.answers,
		measures: screeningReport.summary,
	};
}

/** Keeps the message in the bucket, and the JSON schema Haiku answers in beside it. */
export async function storeScreeningSummaryPrompt({
	promptKey,
	schemaKey,
	message,
}: {
	/** Where the message goes: …/interviews/screening/prompts/summary/prompt.txt. */
	promptKey: string;
	/** Where the schema goes: …/interviews/screening/prompts/summary/schema.json. */
	schemaKey: string;
	/** The message Haiku reads. */
	message: string;
}): Promise<void> {
	await Promise.all([
		putText({ key: promptKey, text: message }),
		putJson({ key: schemaKey, value: outputFormat(ScreeningSummarySchema).schema }),
	]);
}

/**
 * Asks Haiku for the screening interview's summary, as config.anthropic's mode says
 * (clients/anthropic.ts): in development the answer comes back read and checked; in production the
 * request goes in a batch, which collectScreeningSummary collects. The whole request is kept under
 * `requestKey` before it is sent.
 */
export async function askForScreeningSummary({
	applicationId,
	message,
	feedback,
	requestKey,
}: {
	/** The application, which names the request in its batch. */
	applicationId: ApplicationId;
	/** The message. */
	message: string;
	/** The last answer and the rules it broke; null the first time. */
	feedback: Feedback<SummaryAnswer>;
	/** Where to keep the request: …/interviews/screening/prompts/summary/attempt-1.json. */
	requestKey: string;
}): Promise<Asked<SummaryAnswer>> {
	const request = buildSummaryRequest({
		instructions: screeningSummaryInstructions,
		schema: ScreeningSummarySchema,
		message,
		feedback,
	});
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
	batchId: string,
): Promise<CheckedAnswer<SummaryAnswer>> {
	return readSummaryAnswer(await received(batchId), ScreeningSummarySchema);
}
