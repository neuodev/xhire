/**
 * The LinkedIn summary's activities, each one step of writing it (workflows/application/summary.ts), and
 * each safe to retry:
 *
 *   readLinkedinSummarySources → (the workflow renders the message) → storeLinkedinSummaryPrompt
 *     → askForLinkedinSummary ─┬─ answered (development)
 *                              └─ batched → collectLinkedinSummary
 *     → saveSummary
 */
import { type ApplicationId, storage } from "@xhire/common";
import { models } from "@xhire/db/node";

import { outputFormat, received } from "@/clients/anthropic";
import { putJson, putText, readR2File } from "@/clients/r2";
import { storeRequestAndAsk } from "@/shared/ask";
import type { Asked, CheckedAnswer, Feedback } from "@/shared/attempts";
import { readClefQuestions } from "@/shared/judge";
import {
	LinkedinSummarySchema,
	type LinkedinSummarySources,
	linkedinSummaryInstructions,
} from "@/summary/linkedin";
import { buildSummaryRequest, readSummaryAnswer } from "@/summary/request";
import type { SummaryAnswer } from "@/summary/shared";

/**
 * What the LinkedIn's summary is written from: the prompt Clef read, the questions it was asked and
 * what it answered, and the flags our code raised. Null when Clef read no LinkedIn: none given, one we
 * could not read, or one with nothing to ask about. Reads only.
 */
export async function readLinkedinSummarySources(
	applicationId: ApplicationId,
): Promise<LinkedinSummarySources | null> {
	const linkedinReport = await models.analyses.linkedinReport(applicationId);
	if (linkedinReport === null) return null;
	const [clefPrompt, clefQuestions] = await Promise.all([
		readR2File(linkedinReport.prompt),
		readClefQuestions(storage.applications.analysis.prompts.linkedin.questions(applicationId)),
	]);
	if (clefPrompt === null || clefQuestions === null) return null;
	return {
		clefPrompt,
		clefQuestions,
		clefAnswers: linkedinReport.answers,
		recommendationAnswers: linkedinReport.recommendations.map((recommendation) => ({
			relationship: recommendation.relationship,
			quality: recommendation.quality,
		})),
		flags: linkedinReport.flags,
	};
}

/** Keeps the message in the bucket, and the JSON schema Haiku answers in beside it. */
export async function storeLinkedinSummaryPrompt({
	promptKey,
	schemaKey,
	message,
}: {
	/** Where the message goes: …/prompts/summary/linkedin/prompt.txt. */
	promptKey: string;
	/** Where the schema goes: …/prompts/summary/linkedin/schema.json. */
	schemaKey: string;
	/** The message Haiku reads. */
	message: string;
}): Promise<void> {
	await Promise.all([
		putText({ key: promptKey, text: message }),
		putJson({ key: schemaKey, value: outputFormat(LinkedinSummarySchema).schema }),
	]);
}

/**
 * Asks Haiku for the LinkedIn's summary, as config.anthropic's mode says (clients/anthropic.ts): in
 * development the answer comes back read and checked; in production the request goes in a batch, which
 * collectLinkedinSummary collects. The whole request is kept under `requestKey` before it is sent.
 */
export async function askForLinkedinSummary({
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
	/** Where to keep the request: …/prompts/summary/linkedin/attempt-1.json. */
	requestKey: string;
}): Promise<Asked<SummaryAnswer>> {
	const request = buildSummaryRequest({
		instructions: linkedinSummaryInstructions,
		schema: LinkedinSummarySchema,
		message,
		feedback,
	});
	return await storeRequestAndAsk({
		id: applicationId,
		request,
		requestKey,
		check: (reply) => readSummaryAnswer(reply, LinkedinSummarySchema),
	});
}

/**
 * The batched answer, read and checked, once its batch has ended. Throws the retryable BatchPending
 * while the batch runs: the activity's retry policy is the poll.
 */
export async function collectLinkedinSummary(
	batchId: string,
): Promise<CheckedAnswer<SummaryAnswer>> {
	return readSummaryAnswer(await received(batchId), LinkedinSummarySchema);
}
