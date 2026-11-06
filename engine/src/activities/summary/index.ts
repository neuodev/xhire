import type { Message } from "@anthropic-ai/sdk/resources/messages";
import { heartbeat } from "@temporalio/activity";
import { type ApplicationId, failedChecks } from "@xhire/common";
import { models } from "@xhire/db/node";

import { readAnalyzed, readText } from "@/activities/interview";
import { answerOf, type ClaudeRequest, outputFormat, received, send } from "@/clients/anthropic";
import { putObject } from "@/clients/r2";
import { cvQuestions } from "@/cv/questions";
import { answerLines } from "@/interview/screening/prompt";
import { type Asked, buildConversation, type Feedback, type Reviewed } from "@/shared/attempts";
import { answerKey, schemaKey } from "@/shared/prompts";
import { revision, type SummaryAnswer, summaryMessage } from "@/summary/shared";
import { SUMMARIES, type SummaryArgs, type SummarySubject } from "@/summary/subjects";

/**
 * The summary activities, each one step the summary workflow (workflows/application/summary.ts)
 * strings together, and each safe to retry: reading what the summary is written from, storing the
 * text Sonnet reads, asking Sonnet, collecting a batched answer, saving the summary.
 *
 *   readSummarySources → storeSummaryPrompt → askForSummary ─┬─ answered (development)
 *                                                            └─ batched → collectSummary (production)
 *                      → saveSummary
 */

/** Room for the answer, some 1,500 tokens, and the thinking before it. */
const SUMMARY_MAX_TOKENS = 8_000;

/** How hard Sonnet thinks before answering: the ARQ schema walks it through, and a summary is short. */
const SUMMARY_EFFORT = "low";

/** How the text Sonnet reads is stored. */
const TEXT_TYPE = "text/plain; charset=utf-8";

/** How the schema, each request and the answer are stored. */
const JSON_TYPE = "application/json";

/** The indent what is stored as JSON is written with, for a person to read it. */
const JSON_INDENT = 2;

/** Turns what is stored into the bytes the bucket keeps. */
const encoder = new TextEncoder();

/** Each subject's message (summary/shared.ts, `summaryMessage`); null with nothing to summarise. */
const SOURCES: Record<SummarySubject, (applicationId: ApplicationId) => Promise<string | null>> = {
	cv: readCvSources,
};

/** What the summary is written from. Reads only, so a retry reads again. */
export async function readSummarySources({
	applicationId,
	subject,
}: SummaryArgs): Promise<string | null> {
	return await SOURCES[subject](applicationId);
}

/**
 * The CV's message: the text Clef read (the job, then the CV), kept in the bucket under its report's
 * key, and what Clef found, each with what it means (cv/criteria.ts). Null for a CV not analyzed or not read (unreadable, or a scan), or whose
 * text the bucket no longer holds.
 */
async function readCvSources(applicationId: ApplicationId): Promise<string | null> {
	const analyzed = await readAnalyzed(applicationId);
	const text = await readText(analyzed.cv?.prompt);
	if (analyzed.cv === null || text === null) return null;
	return summaryMessage({ text, findings: answerLines(analyzed.cv.answers, cvQuestions.render()) });
}

/**
 * Keeps the text Sonnet reads in the bucket, under the key the workflow names, and the JSON schema
 * it answers in next to it (shared/prompts.ts, `schemaKey`).
 */
export async function storeSummaryPrompt({
	key,
	subject,
	text,
}: {
	/** Where the text goes: prompts/<application>/summaries/<subject>.txt. */
	key: string;
	/** What it summarises, which picks the schema. */
	subject: SummarySubject;
	/** What Sonnet reads. */
	text: string;
}): Promise<void> {
	const schema = JSON.stringify(outputFormat(SUMMARIES[subject].schema).schema, null, JSON_INDENT);
	await Promise.all([
		putObject({ key, bytes: encoder.encode(text), contentType: TEXT_TYPE }),
		putObject({ key: schemaKey(key), bytes: encoder.encode(schema), contentType: JSON_TYPE }),
	]);
}

/**
 * Asks Sonnet for the summary, from `message`, as config.anthropic's mode says
 * (clients/anthropic.ts): in development the answer comes back read and reviewed; in production the
 * request goes in a batch, which collectSummary collects. With `feedback`, Sonnet writes it again,
 * fixing the rules its last answer broke. The whole request is kept under `requestKey` first, one per
 * attempt, so a request Claude refuses is kept too.
 */
export async function askForSummary({
	applicationId,
	subject,
	message,
	feedback,
	requestKey,
}: SummaryArgs & {
	/** The text Sonnet writes the summary from. */
	message: string;
	/** The last answer and the rules it broke; null the first time. */
	feedback: Feedback<SummaryAnswer>;
	/** Where to keep the request: prompts/<application>/summaries/<subject>-attempt-<n>.request.json. */
	requestKey: string;
}): Promise<Asked<SummaryAnswer>> {
	const request = summaryRequest({ subject, message, feedback });

	/** Kept before it is sent, so a request Claude refuses is kept as well. */
	const kept = JSON.stringify(request, null, JSON_INDENT);
	await putObject({ key: requestKey, bytes: encoder.encode(kept), contentType: JSON_TYPE });

	/**
	 * A batched request has no answer yet: collectSummary collects it. Each event Sonnet streams is a
	 * heartbeat, so a slow answer runs on and a stalled one stops.
	 */
	const sent = await send({ id: applicationId, request, see: () => heartbeat() });
	if (sent.kind === "batched") return sent;
	return { kind: "answered", reviewed: read(subject, sent.message) };
}

/**
 * The batched answer, read and reviewed, once its batch has ended. Throws the retryable BatchPending
 * while the batch runs: the activity's retry policy is the poll.
 */
export async function collectSummary({
	subject,
	batchId,
}: {
	/** What it summarises, which picks the schema. */
	subject: SummarySubject;
	/** The batch the request went in. */
	batchId: string;
}): Promise<Reviewed<SummaryAnswer>> {
	return read(subject, await received(batchId));
}

/**
 * The request: the subject's cached instructions, the message, and its schema. Asked again, the
 * conversation goes on from Sonnet's last answer, then the rules it broke (summary/shared.ts,
 * `revision`), answered in the same schema.
 */
function summaryRequest({
	subject,
	message,
	feedback,
}: {
	/** What it summarises. */
	subject: SummarySubject;
	/** The text Sonnet reads. */
	message: string;
	/** The last answer and the rules it broke; null the first time. */
	feedback: Feedback<SummaryAnswer>;
}): ClaudeRequest {
	const summarizing = SUMMARIES[subject];
	return {
		model: summarizing.usage.model,
		max_tokens: SUMMARY_MAX_TOKENS,
		system: [
			{ type: "text", text: summarizing.instructions, cache_control: { type: "ephemeral" } },
		],
		messages: buildConversation({ message, feedback, revision }),
		output_config: { effort: SUMMARY_EFFORT, format: outputFormat(summarizing.schema) },
	};
}

/** The summary in Sonnet's answer, the checks it says it fails, and the tokens it took. */
function read(subject: SummarySubject, message: Message): Reviewed<SummaryAnswer> {
	const answered = answerOf(message, SUMMARIES[subject].schema);
	return { ...answered, failed: failedChecks(answered.answer.checks) };
}

/**
 * Saves the summary, replacing an earlier one of the subject, and keeps Sonnet's whole answer (its
 * recap, evidence and checks) next to the text it read, for debugging:
 *   prompts/<application>/summaries/cv.txt → prompts/<application>/summaries/cv.json
 */
export async function saveSummary({
	applicationId,
	subject,
	prompt,
	answer,
	createdAt,
}: SummaryArgs & {
	/** The key of the text Sonnet read. */
	prompt: string;
	/** Sonnet's answer, kept. */
	answer: SummaryAnswer;
	/** When it was written, in ms since the epoch: the workflow's clock. */
	createdAt: number;
}): Promise<void> {
	const kept = JSON.stringify(answer, null, JSON_INDENT);
	await putObject({ key: answerKey(prompt), bytes: encoder.encode(kept), contentType: JSON_TYPE });
	await models.summaries.save({
		applicationId,
		subject,
		version: SUMMARIES[subject].version,
		text: answer.summary,
		createdAt,
	});
}
