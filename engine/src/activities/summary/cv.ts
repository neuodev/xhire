/**
 * The CV summary's activities, each one step of writing it (workflows/application/summary.ts), and each
 * safe to retry:
 *
 *   readCvSummarySources → (the workflow renders the message) → storeSummaryPrompt
 *     → askForCvSummary ─┬─ answered (development)
 *                        └─ batched → collectCvSummary
 *     → saveSummary
 */
import type { ApplicationId, ClaudeBatchId } from "@xhire/common";
import { models } from "@xhire/db/node";
import type { SummaryAsking } from "@/activities/summary";
import { buildOutputFormat, collectBatchAnswer } from "@/clients/anthropic";
import { putJson } from "@/clients/r2";
import { storeRequestAndAsk } from "@/shared/ask";
import type { Asked, CheckedAnswer } from "@/shared/attempts";
import { CvSummarySchema, type CvSummarySources, cvSummaryInstructions } from "@/summary/cv";
import { buildSummaryRequest, readSummaryAnswer } from "@/summary/request";
import type { SummaryAnswer } from "@/summary/shared";

/**
 * What the CV's summary is written from: what Clef answered. Null when Clef read no CV: not analyzed
 * yet, one that does not open, or a scan with no text. Reads only.
 */
export async function readCvSummarySources(
	applicationId: ApplicationId,
): Promise<CvSummarySources | null> {
	/** A skipped CV asked Clef nothing. */
	const cvReport = await models.analyses.cvReport(applicationId);
	if (cvReport === null || cvReport.skipped !== null) return null;
	return { clefAnswers: cvReport.answers };
}

/**
 * Asks Haiku for the CV's summary, as config.anthropic's mode says (clients/anthropic.ts): in
 * development the answer comes back read and checked; in production the request goes in a batch, which
 * collectCvSummary collects. The schema it answers in, and the whole request, are kept before it is sent.
 */
export async function askForCvSummary({
	applicationId,
	message,
	feedback,
	requestKey,
	schemaKey,
}: SummaryAsking): Promise<Asked<SummaryAnswer>> {
	const request = buildSummaryRequest({
		instructions: cvSummaryInstructions,
		schema: CvSummarySchema,
		message,
		feedback,
	});
	await putJson({ key: schemaKey, value: buildOutputFormat(CvSummarySchema).schema });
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
export async function collectCvSummary(
	batchId: ClaudeBatchId,
): Promise<CheckedAnswer<SummaryAnswer>> {
	return readSummaryAnswer(await collectBatchAnswer(batchId), CvSummarySchema);
}
