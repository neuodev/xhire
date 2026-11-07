import type { Message } from "@anthropic-ai/sdk/resources/messages";
import { heartbeat } from "@temporalio/activity";
import {
	type ApplicationId,
	type ClefQuestions,
	ClefQuestionsSchema,
	failedChecks,
	storage,
} from "@xhire/common";
import { models } from "@xhire/db/node";
import { ScreeningReportSchema } from "@xhire/db/schemas";

import { readAnalyzed, readText } from "@/activities/interview";
import { answerOf, type ClaudeRequest, outputFormat, received, send } from "@/clients/anthropic";
import { putObject } from "@/clients/r2";
import {
	cvFindings,
	githubFindings,
	linkedinFindings,
	type QuestionsByPrompt,
	screeningFindings,
} from "@/interview/screening/prompt";
import { listAsked } from "@/interview/screening/questions";
import { type Asked, buildConversation, type Feedback, type Reviewed } from "@/shared/attempts";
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
	linkedin: readLinkedinSources,
	cv: readCvSources,
	github: readGithubSources,
	screening: readScreeningSources,
};

/** What the summary is written from. Reads only, so a retry reads again. */
export async function readSummarySources({
	applicationId,
	subject,
}: SummaryArgs): Promise<string | null> {
	return await SOURCES[subject](applicationId);
}

/**
 * The CV's message: the text Clef read (the job, then the CV) and what it found. Null for a CV not
 * analyzed or not read (unreadable, or a scan).
 */
async function readCvSources(applicationId: ApplicationId): Promise<string | null> {
	const report = (await readAnalyzed(applicationId)).cv;
	if (report === null || report.skipped !== null) return null;
	return await buildMessage({
		text: report.prompt,
		prompts: [report.prompt],
		findings: (asked) => cvFindings(report, asked),
	});
}

/**
 * The LinkedIn's message: the text Clef read (the job, the profile, the CV, the recommendations, their
 * posts and comments) and what it and our code found. With nothing to ask Clef, as of an empty
 * profile, there is no text, and the message is our code's flags. Null for a LinkedIn not analyzed or
 * not read.
 */
async function readLinkedinSources(applicationId: ApplicationId): Promise<string | null> {
	const report = (await readAnalyzed(applicationId)).linkedin;
	if (report === null || report.skipped !== null) return null;
	return await buildMessage({
		text: report.prompt,
		prompts: [report.prompt],
		findings: (asked) => linkedinFindings(report, asked),
	});
}

/**
 * The GitHub's message: the text Clef picked the repositories from (the job, then each repository with
 * the opening of its README) and what it and our code found, each repository read closely by its
 * counts and answers. The texts with their code stay out, and so does any secret committed there.
 * With no repository of their own there is no text, and the message is what our code measured: their
 * activity and open source. Null for a GitHub not analyzed or not read.
 */
async function readGithubSources(applicationId: ApplicationId): Promise<string | null> {
	const report = (await readAnalyzed(applicationId)).github;
	if (report === null || report.skipped !== null) return null;
	return await buildMessage({
		text: report.pick?.prompt,
		prompts: report.repositories.map((repository) => repository.prompt),
		findings: (asked) => githubFindings(report, asked),
	});
}

/**
 * The screening interview's message: the text Clef read (the job, the CV, what the analysis found, the plan,
 * the interviewer's notes, then every call's transcript, in order) and what it and our code found, each
 * question asked named by its words. Null for an interview not evaluated, or one with nothing to evaluate
 * (no question done, or no transcript).
 */
async function readScreeningSources(applicationId: ApplicationId): Promise<string | null> {
	const interview = await models.interviews.readByKind({ applicationId, kind: "screening" });
	if (interview === null) return null;
	const [evaluation, sections] = await Promise.all([
		models.interviews.readEvaluation(interview.id),
		models.interviews.readSections(interview.id),
	]);
	if (evaluation === null || evaluation.report.skipped !== null) return null;
	const report = ScreeningReportSchema.parse(evaluation.report);
	const questions = listAsked(sections).map((question) => question.question);
	return await buildMessage({
		text: report.prompt,
		prompts: [report.prompt],
		findings: (asked) => screeningFindings(report, questions, asked),
	});
}

/**
 * The message, from the text kept under `text` and the findings, each answer with what its option
 * means, read from the questions Clef was asked over `prompts`. With no text, or one the bucket no
 * longer holds, the findings are all it has (summary/shared.ts, `summaryMessage`).
 *   prompts ["…/prompts/cv/prompt.txt"] → asked { "…/prompts/cv/prompt.txt": { seniority: … } }
 *   → findings ["seniority: senior (80%). Owns large pieces of work end to end, …"]
 */
async function buildMessage({
	text,
	prompts,
	findings,
}: {
	/** The key of the text Clef read; none when it read nothing. */
	text: string | null | undefined;
	/** The keys of the texts Clef answered the findings over. */
	prompts: (string | null)[];
	/** The findings, given the questions asked. */
	findings: (asked: QuestionsByPrompt) => string[];
}): Promise<string> {
	const [read, asked] = await Promise.all([readText(text), readQuestions(prompts)]);
	return summaryMessage({ text: read, findings: findings(asked) });
}

/**
 * The questions Clef was asked over each text, kept next to it (shared/judge.ts), by the text's key. A
 * text not read, or whose questions the bucket no longer holds, has none.
 */
async function readQuestions(prompts: (string | null)[]): Promise<QuestionsByPrompt> {
	const read = await Promise.all(
		prompts
			.filter((prompt) => prompt !== null)
			.map(async (prompt): Promise<[string, ClefQuestions][]> => {
				const kept = await readText(storage.clef.questions(prompt));
				if (kept === null) return [];
				return [[prompt, ClefQuestionsSchema.parse(JSON.parse(kept))]];
			}),
	);
	return Object.fromEntries(read.flat());
}

/**
 * Keeps the text Sonnet reads in the bucket, and the JSON schema it answers in next to it, under the
 * keys the workflow names.
 */
export async function storeSummaryPrompt({
	prompt,
	schema,
	subject,
	text,
}: {
	/** Where the text goes: …/summaries/prompts/<subject>/prompt.txt. */
	prompt: string;
	/** Where the schema goes: …/summaries/prompts/<subject>/schema.json. */
	schema: string;
	/** What it summarises, which picks the schema. */
	subject: SummarySubject;
	/** What Sonnet reads. */
	text: string;
}): Promise<void> {
	const format = JSON.stringify(outputFormat(SUMMARIES[subject].schema).schema, null, JSON_INDENT);
	await Promise.all([
		putObject({ key: prompt, bytes: encoder.encode(text), contentType: TEXT_TYPE }),
		putObject({ key: schema, bytes: encoder.encode(format), contentType: JSON_TYPE }),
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
	/** Where to keep the request: …/summaries/prompts/<subject>/attempt-<n>.json. */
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
 *   …/summaries/prompts/cv/prompt.txt → …/summaries/prompts/cv/answer.json
 */
export async function saveSummary({
	applicationId,
	subject,
	answer,
	createdAt,
}: SummaryArgs & {
	/** Sonnet's answer, kept. */
	answer: SummaryAnswer;
	/** When it was written, in ms since the epoch: the workflow's clock. */
	createdAt: number;
}): Promise<void> {
	const kept = JSON.stringify(answer, null, JSON_INDENT);
	const key = storage.applications.summaries.prompts.subject.answer(applicationId, subject);
	await putObject({ key, bytes: encoder.encode(kept), contentType: JSON_TYPE });
	await models.summaries.save({
		applicationId,
		subject,
		version: SUMMARIES[subject].version,
		text: answer.summary,
		createdAt,
	});
}
