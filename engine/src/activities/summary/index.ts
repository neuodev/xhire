/**
 * What every stage's summary does the same, before it is asked and once it is written (each stage's own
 * steps: cv.ts).
 */
import type { ApplicationId } from "@xhire/common";
import { models } from "@xhire/db/node";
import type { Summary } from "@xhire/db/schemas";

import { putJson, putText } from "@/clients/r2";
import type { Feedback } from "@/shared/attempts";
import { SUMMARY_VERSION, type SummaryAnswer } from "@/summary/shared";

/** What asking Haiku for a summary takes, whatever the stage (each stage's askFor…Summary). */
export type SummaryAsking = {
	/** The application, which names the request in its batch. */
	applicationId: ApplicationId;
	/** The message Haiku reads. */
	message: string;
	/** The last answer and the rules it broke; null the first time. */
	feedback: Feedback<SummaryAnswer>;
	/** Where to keep the request: …/prompts/summary/cv/attempt-1.json. */
	requestKey: string;
	/** Where to keep the schema Haiku answers in: …/prompts/summary/cv/schema.json. */
	schemaKey: string;
};

/** Keeps the message Haiku reads in the bucket, before it is sent. */
export async function storeSummaryPrompt({
	promptKey,
	message,
}: {
	/** Where the message goes: …/prompts/summary/cv/prompt.txt. */
	promptKey: string;
	/** The message Haiku reads. */
	message: string;
}): Promise<void> {
	await putText({ key: promptKey, text: message });
}

/**
 * Saves the summary, replacing the subject's earlier one, and keeps Haiku's whole answer (its recap,
 * evidence and checks) beside what it read, to debug from.
 */
export async function saveSummary({
	applicationId,
	subject,
	answer,
	answerKey,
	createdAt,
}: {
	/** The application it summarises. */
	applicationId: ApplicationId;
	/** What it summarises. */
	subject: Summary["subject"];
	/** Haiku's whole answer. */
	answer: SummaryAnswer;
	/** Where the answer goes: …/prompts/summary/cv/answer.json. */
	answerKey: string;
	/** When it was written, in ms since the epoch: the workflow's clock. */
	createdAt: number;
}): Promise<void> {
	await putJson({ key: answerKey, value: answer });
	await models.summaries.save({
		applicationId,
		subject,
		version: SUMMARY_VERSION,
		textByLocale: answer.summary,
		createdAt,
	});
}
