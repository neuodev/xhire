/**
 * The assessment summary's activities, each one step of writing it (workflows/application/summary.ts),
 * and each safe to retry:
 *
 *   readAssessmentSummarySources → (the workflow renders the message) → storeSummaryPrompt
 *     → askForAssessmentSummary ─┬─ answered (development)
 *                                └─ batched → collectAssessmentSummary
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
	AssessmentSummarySchema,
	type AssessmentSummarySources,
	assessmentSummaryInstructions,
} from "@/summary/assessment";
import { buildSummaryRequest, readSummaryAnswer } from "@/summary/request";
import type { SummaryAnswer } from "@/summary/shared";

/**
 * What the assessment's summary is written from: the questions Clef was asked and what it answered, and
 * what our code counted. Null when Clef read no submission: not evaluated yet,
 * or nothing in the archive to read. Reads only.
 */
export async function readAssessmentSummarySources(
	applicationId: ApplicationId,
): Promise<AssessmentSummarySources | null> {
	/** A submission with nothing read has no counts. */
	const evaluation = await models.assessments.evaluations.readEvaluation(applicationId);
	if (evaluation === null) return null;
	const assessmentReport = evaluation.report;
	const submissionCounts = assessmentReport.summary;
	if (submissionCounts === null) return null;

	const clefQuestions = await readClefQuestions(
		storage.applications.assessment.prompts.evaluation.questions(applicationId),
	);
	if (clefQuestions === null) return null;
	return {
		clefQuestions,
		clefAnswers: assessmentReport.answers,
		counts: {
			files: submissionCounts.files,
			commits: submissionCounts.commits,
			pullRequests: submissionCounts.pullRequests,
			issues: submissionCounts.issues,
		},
	};
}

/**
 * Asks Haiku for the assessment's summary, as config.anthropic's mode says (clients/anthropic.ts): in
 * development the answer comes back read and checked; in production the request goes in a batch, which
 * collectAssessmentSummary collects. The schema it answers in, and the whole request, are kept before it
 * is sent.
 */
export async function askForAssessmentSummary({
	applicationId,
	message,
	feedback,
	requestKey,
	schemaKey,
}: SummaryAsking): Promise<Asked<SummaryAnswer>> {
	const request = buildSummaryRequest({
		instructions: assessmentSummaryInstructions,
		schema: AssessmentSummarySchema,
		message,
		feedback,
	});
	await putJson({ key: schemaKey, value: buildOutputFormat(AssessmentSummarySchema).schema });
	return await storeRequestAndAsk({
		id: applicationId,
		request,
		requestKey,
		check: (reply) => readSummaryAnswer(reply, AssessmentSummarySchema),
	});
}

/**
 * The batched answer, read and checked, once its batch has ended. Throws the retryable BatchPending
 * while the batch runs: the activity's retry policy is the poll.
 */
export async function collectAssessmentSummary(
	batchId: ClaudeBatchId,
): Promise<CheckedAnswer<SummaryAnswer>> {
	return readSummaryAnswer(await collectBatchAnswer(batchId), AssessmentSummarySchema);
}
