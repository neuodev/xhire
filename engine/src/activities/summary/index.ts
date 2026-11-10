/** What every stage's summary does the same once written (each stage's own steps: cv.ts). */
import type { ApplicationId } from "@xhire/common";
import { models } from "@xhire/db/node";
import type { Summary } from "@xhire/db/schemas";

import { putJson } from "@/clients/r2";
import { SUMMARY_VERSION, type SummaryAnswer } from "@/summary/shared";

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
