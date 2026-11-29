/**
 * The LinkedIn summary's activities, each one step of writing it (workflows/application/summary.ts), and
 * each safe to retry:
 *
 *   readLinkedinSummarySources → (the workflow renders the message) → storeSummaryPrompt
 *     → askForLinkedinSummary ─┬─ answered (development)
 *                              └─ batched → collectLinkedinSummary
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
import {
	LinkedinSummarySchema,
	type LinkedinSummarySources,
	linkedinSummaryInstructions,
} from "@/summary/linkedin";
import { buildSummaryRequest, readSummaryAnswer } from "@/summary/request";
import type { SummaryAnswer } from "@/summary/shared";

/**
 * What the LinkedIn's summary is written from: the questions Clef was asked and what it answered, and
 * the flags our code raised. Null when Clef read no LinkedIn: none given, one we
 * could not read, or one with nothing to ask about. Reads only.
 */
export async function readLinkedinSummarySources(
	applicationId: ApplicationId,
): Promise<LinkedinSummarySources | null> {
	const linkedinReport = await models.analyses.linkedinReport(applicationId);
	if (linkedinReport === null) return null;
	const clefQuestions = await readClefQuestions(
		storage.applications.analysis.prompts.linkedin.questions(applicationId),
	);
	if (clefQuestions === null) return null;
	return {
		clefQuestions,
		clefAnswers: linkedinReport.answers,
		recommendationAnswers: linkedinReport.recommendations.map((recommendation) => ({
			relationship: recommendation.relationship,
			quality: recommendation.quality,
		})),
		flags: linkedinReport.flags,
	};
}

/**
 * Asks Haiku for the LinkedIn's summary, as config.anthropic's mode says (clients/anthropic.ts): in
 * development the answer comes back read and checked; in production the request goes in a batch, which
 * collectLinkedinSummary collects. The schema it answers in, and the whole request, are kept before it is
 * sent.
 */
export async function askForLinkedinSummary({
	applicationId,
	message,
	feedback,
	requestKey,
	schemaKey,
}: SummaryAsking): Promise<Asked<SummaryAnswer>> {
	const request = buildSummaryRequest({
		instructions: linkedinSummaryInstructions,
		schema: LinkedinSummarySchema,
		message,
		feedback,
	});
	await putJson({ key: schemaKey, value: buildOutputFormat(LinkedinSummarySchema).schema });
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
	batchId: ClaudeBatchId,
): Promise<CheckedAnswer<SummaryAnswer>> {
	return readSummaryAnswer(await collectBatchAnswer(batchId), LinkedinSummarySchema);
}
