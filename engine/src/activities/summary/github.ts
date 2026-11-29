/**
 * The GitHub summary's activities, each one step of writing it (workflows/summary), and
 * each safe to retry:
 *
 *   readGithubSummarySources → (the workflow renders the message) → storeSummaryPrompt
 *     → askForGithubSummary ─┬─ answered (development)
 *                            └─ batched → collectGithubSummary
 *     → saveSummary
 */
import { type ApplicationId, type ClaudeBatchId, storage } from "@xhire/common";
import { models } from "@xhire/db/node";
import type { GithubReport } from "@xhire/db/schemas";
import type { SummaryAsking } from "@/activities/summary";
import { buildOutputFormat, collectBatchAnswer } from "@/clients/anthropic";
import { putJson } from "@/clients/r2";
import { storeRequestAndAsk } from "@/shared/ask";
import type { Asked, CheckedAnswer } from "@/shared/attempts";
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
 * What the GitHub's summary is written from: what our code counted, the questions Clef was asked about
 * the pull requests and what it answered, and each repository read closely with the questions Clef was
 * asked about it. Null when Clef picked from no repository: none given, one we could not read, or
 * one with no repository of their own. Reads only.
 */
export async function readGithubSummarySources(
	applicationId: ApplicationId,
): Promise<GithubSummarySources | null> {
	/**
	 * A GitHub that was skipped has nothing picked, and no open source; one with no repository of their
	 * own asked Clef nothing to pick from.
	 */
	const githubReport = await models.analyses.githubReport(applicationId);
	if (githubReport === null || githubReport.openSource === null) return null;
	if (githubReport.pick === null || githubReport.pick.prompt === null) return null;
	const openSource = githubReport.openSource;

	const [pullRequestQuestions, repositories] = await Promise.all([
		readClefQuestions(GITHUB_FILES.pullRequests.questions(applicationId)),
		Promise.all(
			githubReport.repositories.map((closelyRead) =>
				readRepositorySources(applicationId, closelyRead),
			),
		),
	]);
	return {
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

/**
 * A repository read closely, with the questions Clef was asked about it, found under its name, which
 * stays here: the message numbers repositories, so nothing the candidate named reaches Haiku.
 */
async function readRepositorySources(
	applicationId: ApplicationId,
	closelyRead: GithubReport["repositories"][number],
): Promise<RepositorySummarySources> {
	const questionsKey = GITHUB_FILES.repositories.repository.questions(
		applicationId,
		closelyRead.name,
	);
	return {
		commits: closelyRead.commits,
		conventional: closelyRead.conventional.level,
		clefQuestions: await readClefQuestions(questionsKey),
		clefAnswers: closelyRead.answers,
	};
}

/**
 * Asks Haiku for the GitHub's summary, as config.anthropic's mode says (clients/anthropic.ts): in
 * development the answer comes back read and checked; in production the request goes in a batch, which
 * collectGithubSummary collects. The schema it answers in, and the whole request, are kept before it is
 * sent.
 */
export async function askForGithubSummary({
	applicationId,
	message,
	feedback,
	requestKey,
	schemaKey,
}: SummaryAsking): Promise<Asked<SummaryAnswer>> {
	const request = buildSummaryRequest({
		instructions: githubSummaryInstructions,
		schema: GithubSummarySchema,
		message,
		feedback,
	});
	await putJson({ key: schemaKey, value: buildOutputFormat(GithubSummarySchema).schema });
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
export async function collectGithubSummary(
	batchId: ClaudeBatchId,
): Promise<CheckedAnswer<SummaryAnswer>> {
	return readSummaryAnswer(await collectBatchAnswer(batchId), GithubSummarySchema);
}
