/**
 * The technical summary's activities, each one step of writing it (workflows/application/summary.ts),
 * and each safe to retry:
 *
 *   readTechnicalSummarySources → (the workflow renders the message) → storeTechnicalSummaryPrompt
 *     → askForTechnicalSummary ─┬─ answered (development)
 *                               └─ batched → collectTechnicalSummary
 *     → saveSummary
 */
import { type ApplicationId, storage } from "@xhire/common";
import { models } from "@xhire/db/node";

import { outputFormat, received } from "@/clients/anthropic";
import { putJson, putText } from "@/clients/r2";
import { storeRequestAndAsk } from "@/shared/ask";
import type { Asked, CheckedAnswer, Feedback } from "@/shared/attempts";
import { readClefQuestions } from "@/shared/judge";
import { buildSummaryRequest, readSummaryAnswer } from "@/summary/request";
import type { SummaryAnswer } from "@/summary/shared";
import {
	TechnicalSummarySchema,
	type TechnicalSummarySources,
	technicalSummaryInstructions,
} from "@/summary/technical";

/**
 * What the technical interview's summary is written from: the questions Clef was asked about the
 * assessment review (kept as `review`) and the DSA question (kept as `coding`), what it answered, and
 * what our code measured. Null when Clef read nothing: not evaluated, skipped, or the bucket no longer
 * keeps either half's questions. Reads only.
 */
export async function readTechnicalSummarySources(
	applicationId: ApplicationId,
): Promise<TechnicalSummarySources | null> {
	/** A skipped evaluation asked Clef nothing. */
	const technicalReport = await models.interviews.technicalReport(applicationId);
	if (technicalReport === null || technicalReport.skipped !== null) return null;

	/** A half Clef was not asked about kept no questions, so it reads as null. */
	const evaluationFiles = storage.applications.interviews.technical.prompts.evaluation;
	const [assessmentReview, dsaQuestion] = await Promise.all([
		readClefQuestions(evaluationFiles.review.questions(applicationId)),
		readClefQuestions(evaluationFiles.coding.questions(applicationId)),
	]);
	if (assessmentReview === null && dsaQuestion === null) return null;
	return {
		clefQuestions: { assessmentReview, dsaQuestion },
		clefAnswers: technicalReport.answers,
		measures: technicalReport.summary,
	};
}

/** Keeps the message in the bucket, and the JSON schema Haiku answers in beside it. */
export async function storeTechnicalSummaryPrompt({
	promptKey,
	schemaKey,
	message,
}: {
	/** Where the message goes: …/interviews/technical/prompts/summary/prompt.txt. */
	promptKey: string;
	/** Where the schema goes: …/interviews/technical/prompts/summary/schema.json. */
	schemaKey: string;
	/** The message Haiku reads. */
	message: string;
}): Promise<void> {
	await Promise.all([
		putText({ key: promptKey, text: message }),
		putJson({ key: schemaKey, value: outputFormat(TechnicalSummarySchema).schema }),
	]);
}

/**
 * Asks Haiku for the technical interview's summary, as config.anthropic's mode says
 * (clients/anthropic.ts): in development the answer comes back read and checked; in production the
 * request goes in a batch, which collectTechnicalSummary collects. The whole request is kept under
 * `requestKey` before it is sent.
 */
export async function askForTechnicalSummary({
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
	/** Where to keep the request: …/interviews/technical/prompts/summary/attempt-1.json. */
	requestKey: string;
}): Promise<Asked<SummaryAnswer>> {
	const request = buildSummaryRequest({
		instructions: technicalSummaryInstructions,
		schema: TechnicalSummarySchema,
		message,
		feedback,
	});
	return await storeRequestAndAsk({
		id: applicationId,
		request,
		requestKey,
		check: (reply) => readSummaryAnswer(reply, TechnicalSummarySchema),
	});
}

/**
 * The batched answer, read and checked, once its batch has ended. Throws the retryable BatchPending
 * while the batch runs: the activity's retry policy is the poll.
 */
export async function collectTechnicalSummary(
	batchId: string,
): Promise<CheckedAnswer<SummaryAnswer>> {
	return readSummaryAnswer(await received(batchId), TechnicalSummarySchema);
}
