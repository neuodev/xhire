/**
 * The GitHub summary's activities, each one step of writing it (workflows/application/summary.ts), and
 * each safe to retry:
 *
 *   readGithubSummarySources → (the workflow renders the message) → storeGithubSummaryPrompt
 *     → askForGithubSummary ─┬─ answered (development)
 *                            └─ batched → collectGithubSummary
 *     → saveSummary
 */
import { type ApplicationId, storage } from "@xhire/common";
import { models } from "@xhire/db/node";
import type { GithubReport } from "@xhire/db/schemas";

import { outputFormat, received } from "@/clients/anthropic";
import { putJson, putText, readR2File } from "@/clients/r2";
import { storeRequestAndAsk } from "@/shared/ask";
import type { Asked, CheckedAnswer, Feedback } from "@/shared/attempts";
import { readClefQuestions } from "@/shared/judge";
import {
	GithubSummarySchema,
	type GithubSummarySources,
	githubSummaryInstructions,
	type RepositorySummarySources,
} from "@/summary/github";
import { buildSummaryRequest, readSummaryAnswer } from "@/summary/request";
import type { SummaryAnswer } from "@/summary/shared";

/** Where analysing the GitHub kept what it sent Clef. */
const GITHUB_FILES = storage.applications.analysis.prompts.github;

/**
 * What the GitHub's summary is written from: the prompts Clef read to pick the repositories and to judge
 * the pull requests, what our code counted, and each repository read closely with the questions Clef
 * was asked about it. Null when Clef picked from no repository: none given, one we could not read, or
 * one with no repository of their own. Reads only.
 */
export async function readGithubSummarySources(
	applicationId: ApplicationId,
): Promise<GithubSummarySources | null> {
	/** A GitHub that was skipped has nothing picked, and no open source. */
	const githubReport = await models.analyses.githubReport(applicationId);
	if (githubReport === null || githubReport.pick === null || githubReport.openSource === null)
		return null;
	const openSource = githubReport.openSource;

	const [pickPrompt, pullRequestsPrompt, pullRequestQuestions, repositories] = await Promise.all([
		readR2File(githubReport.pick.prompt),
		readR2File(openSource.prompt),
		readClefQuestions(GITHUB_FILES.pullRequests.questions(applicationId)),
		Promise.all(
			githubReport.repositories.map((closelyRead) =>
				readRepositorySources(applicationId, closelyRead),
			),
		),
	]);
	if (pickPrompt === null) return null;
	return {
		pickPrompt,
		pullRequestsPrompt,
		activity: githubReport.activity,
		openSource: {
			level: openSource.level,
			mergedCount: openSource.mergedCount,
			pullRequestCount: openSource.pullRequestCount,
			issueCount: openSource.issueCount,
		},
		pullRequestQuestions,
		pullRequestAnswers: openSource.answers,
		repositories,
	};
}

/** A repository read closely, with the questions Clef was asked about it. */
async function readRepositorySources(
	applicationId: ApplicationId,
	closelyRead: GithubReport["repositories"][number],
): Promise<RepositorySummarySources> {
	const questionsKey = GITHUB_FILES.repositories.repository.questions(
		applicationId,
		closelyRead.name,
	);
	return {
		name: closelyRead.name,
		commits: closelyRead.commits,
		conventional: closelyRead.conventional.level,
		clefQuestions: await readClefQuestions(questionsKey),
		clefAnswers: closelyRead.answers,
	};
}

/** Keeps the message in the bucket, and the JSON schema Haiku answers in beside it. */
export async function storeGithubSummaryPrompt({
	promptKey,
	schemaKey,
	message,
}: {
	/** Where the message goes: …/prompts/summary/github/prompt.txt. */
	promptKey: string;
	/** Where the schema goes: …/prompts/summary/github/schema.json. */
	schemaKey: string;
	/** The message Haiku reads. */
	message: string;
}): Promise<void> {
	await Promise.all([
		putText({ key: promptKey, text: message }),
		putJson({ key: schemaKey, value: outputFormat(GithubSummarySchema).schema }),
	]);
}

/**
 * Asks Haiku for the GitHub's summary, as config.anthropic's mode says (clients/anthropic.ts): in
 * development the answer comes back read and checked; in production the request goes in a batch, which
 * collectGithubSummary collects. The whole request is kept under `requestKey` before it is sent.
 */
export async function askForGithubSummary({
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
	/** Where to keep the request: …/prompts/summary/github/attempt-1.json. */
	requestKey: string;
}): Promise<Asked<SummaryAnswer>> {
	const request = buildSummaryRequest({
		instructions: githubSummaryInstructions,
		schema: GithubSummarySchema,
		message,
		feedback,
	});
	return await storeRequestAndAsk({
		id: applicationId,
		request,
		requestKey,
		check: (reply) => readSummaryAnswer(reply, GithubSummarySchema),
	});
}

/**
 * The batched answer, read and checked, once its batch has ended. Throws the retryable BatchPending
 * while the batch runs: the activity's retry policy is the poll.
 */
export async function collectGithubSummary(batchId: string): Promise<CheckedAnswer<SummaryAnswer>> {
	return readSummaryAnswer(await received(batchId), GithubSummarySchema);
}
