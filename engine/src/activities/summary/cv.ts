/**
 * The CV summary's activities, each one step of writing it (workflows/application/summary.ts), and each
 * safe to retry:
 *
 *   readCvSummarySources → (the workflow renders the message) → storeCvSummaryPrompt
 *     → askForCvSummary ─┬─ answered (development)
 *                        └─ batched → collectCvSummary
 *     → saveSummary
 */
import type { ApplicationId } from "@xhire/common";
import { models } from "@xhire/db/node";

import { outputFormat, received } from "@/clients/anthropic";
import { putJson, putText, readR2File } from "@/clients/r2";
import { storeRequestAndAsk } from "@/shared/ask";
import type { Asked, CheckedAnswer, Feedback } from "@/shared/attempts";
import { CvSummarySchema, type CvSummarySources, cvSummaryInstructions } from "@/summary/cv";
import { buildSummaryRequest, readSummaryAnswer } from "@/summary/request";
import type { SummaryAnswer } from "@/summary/shared";

/**
 * What the CV's summary is written from: the prompt Clef read, and what it answered. Null when Clef read
 * no CV: not analyzed yet, one that does not open, or a scan with no text. Reads only.
 */
export async function readCvSummarySources(
	applicationId: ApplicationId,
): Promise<CvSummarySources | null> {
	const cvReport = await models.analyses.cvReport(applicationId);
	if (cvReport === null) return null;
	const clefPrompt = await readR2File(cvReport.prompt);
	if (clefPrompt === null) return null;
	return { clefPrompt, clefAnswers: cvReport.answers };
}

/** Keeps the message in the bucket, and the JSON schema Haiku answers in beside it. */
export async function storeCvSummaryPrompt({
	promptKey,
	schemaKey,
	message,
}: {
	/** Where the message goes: …/prompts/summary/cv/prompt.txt. */
	promptKey: string;
	/** Where the schema goes: …/prompts/summary/cv/schema.json. */
	schemaKey: string;
	/** The message Haiku reads. */
	message: string;
}): Promise<void> {
	await Promise.all([
		putText({ key: promptKey, text: message }),
		putJson({ key: schemaKey, value: outputFormat(CvSummarySchema).schema }),
	]);
}

/**
 * Asks Haiku for the CV's summary, as config.anthropic's mode says (clients/anthropic.ts): in
 * development the answer comes back read and checked; in production the request goes in a batch, which
 * collectCvSummary collects. The whole request is kept under `requestKey` before it is sent.
 */
export async function askForCvSummary({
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
	/** Where to keep the request: …/prompts/summary/cv/attempt-1.json. */
	requestKey: string;
}): Promise<Asked<SummaryAnswer>> {
	const request = buildSummaryRequest({
		instructions: cvSummaryInstructions,
		schema: CvSummarySchema,
		message,
		feedback,
	});
	return await storeRequestAndAsk({
		id: applicationId,
		request,
		requestKey,
		check: (reply) => readSummaryAnswer(reply, CvSummarySchema),
	});
}

/**
 * The batched answer, read and checked, once its batch has ended. Throws the retryable BatchPending
 * while the batch runs: the activity's retry policy is the poll.
 */
export async function collectCvSummary(batchId: string): Promise<CheckedAnswer<SummaryAnswer>> {
	return readSummaryAnswer(await received(batchId), CvSummarySchema);
}
