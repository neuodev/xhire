/**
 * The assessment summary's activities, each one step of writing it (workflows/application/summary.ts),
 * and each safe to retry:
 *
 *   readAssessmentSummarySources → (the workflow renders the message) → storeAssessmentSummaryPrompt
 *     → askForAssessmentSummary ─┬─ answered (development)
 *                                └─ batched → collectAssessmentSummary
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
	AssessmentSummarySchema,
	type AssessmentSummarySources,
	assessmentSummaryInstructions,
} from "@/summary/assessment";
import { buildSummaryRequest, readSummaryAnswer } from "@/summary/request";
import type { SummaryAnswer } from "@/summary/shared";

/**
 * What the assessment's summary is written from: the prompt Clef read, the questions it was asked and
 * what it answered, and what our code counted. Null when Clef read no submission: not evaluated yet,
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

	const [clefPrompt, clefQuestions] = await Promise.all([
		readR2File(assessmentReport.prompt),
		readClefQuestions(storage.applications.assessment.prompts.evaluation.questions(applicationId)),
	]);
	if (clefPrompt === null || clefQuestions === null) return null;
	return {
		clefPrompt,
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

/** Keeps the message in the bucket, and the JSON schema Haiku answers in beside it. */
export async function storeAssessmentSummaryPrompt({
	promptKey,
	schemaKey,
	message,
}: {
	/** Where the message goes: …/assessment/prompts/summary/prompt.txt. */
	promptKey: string;
	/** Where the schema goes: …/assessment/prompts/summary/schema.json. */
	schemaKey: string;
	/** The message Haiku reads. */
	message: string;
}): Promise<void> {
	await Promise.all([
		putText({ key: promptKey, text: message }),
		putJson({ key: schemaKey, value: outputFormat(AssessmentSummarySchema).schema }),
	]);
}

/**
 * Asks Haiku for the assessment's summary, as config.anthropic's mode says (clients/anthropic.ts): in
 * development the answer comes back read and checked; in production the request goes in a batch, which
 * collectAssessmentSummary collects. The whole request is kept under `requestKey` before it is sent.
 */
export async function askForAssessmentSummary({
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
	/** Where to keep the request: …/assessment/prompts/summary/attempt-1.json. */
	requestKey: string;
}): Promise<Asked<SummaryAnswer>> {
	const request = buildSummaryRequest({
		instructions: assessmentSummaryInstructions,
		schema: AssessmentSummarySchema,
		message,
		feedback,
	});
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
	batchId: string,
): Promise<CheckedAnswer<SummaryAnswer>> {
	return readSummaryAnswer(await received(batchId), AssessmentSummarySchema);
}
