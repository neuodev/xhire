import { ActivityFailure, ApplicationFailure, log, sleep } from "@temporalio/workflow";
import { type ApplicationId, safe, storage } from "@xhire/common";
import type { GithubReport } from "@xhire/db/schemas";

import type { Applicant } from "@/activities/application";
import { type AnalyzedSource, spentOn } from "@/analysis/analyzed";
import { GITHUB_RATE_LIMITED } from "@/github/limits";
import {
	conventionalCommits,
	measureContributionActivity,
	openSourceLevel,
} from "@/github/measures";
import type { GithubProfile, Repository } from "@/github/profile";
import { picked } from "@/github/questions";
import type { RepositoryCode } from "@/github/repository";
import {
	judgeGithubPullRequests,
	judgeGithubRepository,
	pickGithubRepositories,
	readGithubProfile,
	readGithubRepository,
} from "@/workflows/application/activities";

/**
 * Analyzing the candidate's GitHub: the activities read it and ask Clef about it; the workflow
 * measures the levels itself, as they are pure, and picks from Clef's answers. Nothing is
 * scored: the report holds Clef's answers and the levels, and the requests Clef took go beside
 * it, to record what they cost: the pick, the pull requests, and one a picked repository.
 *
 *   no GitHub given            → skipped: no-github
 *   a username naming no user  → skipped: unreadable
 *   otherwise                  → Clef picks the repositories and labels the pull requests,
 *                                side by side; then each picked repository is read closely
 *                                and judged, all at once
 *
 * Whenever GitHub's rate limit stops a read, the run sleeps until GitHub says it may ask again,
 * then reads on (`withinLimits`, github/limits.ts).
 */
export async function analyzeGithub({
	applicationId,
	brief,
	githubUsername,
}: Applicant): Promise<AnalyzedSource<GithubReport>> {
	if (githubUsername === null) return buildSkipped("no-github");
	const profile = await withinLimits(() => readGithubProfile(githubUsername));
	if (profile === null) return buildSkipped("unreadable");

	const { pullRequests } = profile.openSource;
	const [pick, kinds] = await Promise.all([
		pickGithubRepositories({
			brief,
			repositories: profile.repositories,
			files: storage.applications.analysis.prompts.github.pick.files(applicationId),
		}),
		judgeGithubPullRequests({
			pullRequests,
			files: storage.applications.analysis.prompts.github.pullRequests.files(applicationId),
		}),
	]);
	const read = await Promise.all(
		picked(profile.repositories, pick.answers).map((repository) =>
			readAndJudgeRepository({ applicationId, profile, repository }),
		),
	);
	const repositories = read.flat();

	const report: GithubReport = {
		skipped: null,
		activity: measureContributionActivity(profile.calendar),
		pick: {
			repositories: profile.repositories.map(({ name }) => name),
			answers: pick.answers,
			prompt: pick.prompt,
		},
		repositories: repositories.map(({ report: repository }) => repository),
		openSource: {
			level: openSourceLevel(profile.openSource),
			pullRequestCount: profile.openSource.pullRequestCount,
			mergedCount: profile.openSource.mergedCount,
			issueCount: profile.openSource.issueCount,
			// Their descriptions are in what Clef read.
			pullRequests: pullRequests.map(({ body: _, ...pullRequest }) => pullRequest),
			issues: profile.openSource.issues,
			answers: kinds.answers,
			prompt: kinds.prompt,
		},
	};
	const requests = [
		...spentOn("github-pick", pick),
		...spentOn("github-pull-requests", kinds),
		...repositories.flatMap((repository) => repository.requests),
	];
	return { report, requests };
}

/** A repository's report, as GitHub's report holds it. */
type RepositoryReport = GithubReport["repositories"][number];

/** A picked repository and its code, read closely; null when it is gone or empty since listed. */
type Read = { repository: Repository; code: RepositoryCode | null };

/** A picked repository's code, read closely (readGithubRepository). */
function readCode(profile: GithubProfile, repository: Repository): Promise<RepositoryCode | null> {
	return withinLimits(() =>
		readGithubRepository({
			owner: profile.username,
			name: repository.name,
			author: profile.id,
			pushedAt: repository.pushedAt,
		}),
	);
}

/**
 * Calls a GitHub activity, cooling down whenever GitHub's rate limit stops it (github/limits.ts):
 * the activity fails at once with GithubRateLimited, naming when GitHub may be asked again; the
 * run sleeps until then, on a durable timer that costs nothing while it waits, and calls again,
 * as often as it takes. Any other failure is thrown.
 *
 *   readGithubRepository → limited until 14:05 → sleep 14:02 to 14:05 → readGithubRepository → code
 */
export async function withinLimits<T>(call: () => Promise<T>): Promise<T> {
	const result = await safe(call);
	if (!result.errored()) return result.unwrap();
	const error = result.error();
	const until = limitedUntil(error);
	if (until === null) throw error;
	// The workflow's clock, which replays the same.
	const wait = Math.max(until - Date.now(), 0);
	log.info("GitHub's rate limit was reached: cooling down", {
		until: new Date(until).toISOString(),
		waitMs: wait,
	});
	await sleep(wait);
	return withinLimits(call);
}

/**
 * When GitHub may be asked again, in ms since the epoch, when GitHub's rate limit stopped the
 * activity that failed with `error`; null for any other failure.
 */
function limitedUntil(error: Error): number | null {
	if (!(error instanceof ActivityFailure)) return null;
	const { cause } = error;
	if (!(cause instanceof ApplicationFailure) || cause.type !== GITHUB_RATE_LIMITED) return null;
	const until = cause.details?.at(0);
	if (typeof until !== "number") return null;
	return until;
}

/**
 * A picked repository read closely and judged, and what Clef read for it; none when it is gone
 * or empty since it was listed. Every picked repository goes at once; a read GitHub's rate limit
 * stops waits it out on its own (`withinLimits`), and the others go on.
 */
async function readAndJudgeRepository({
	applicationId,
	profile,
	repository,
}: {
	applicationId: ApplicationId;
	profile: GithubProfile;
	repository: Repository;
}): Promise<AnalyzedSource<RepositoryReport>[]> {
	const code = await readCode(profile, repository);
	return judge({ applicationId, repository, code });
}

/** A picked repository judged from its code, and what Clef read for it; none without code. */
async function judge({
	applicationId,
	repository,
	code,
}: {
	applicationId: ApplicationId;
} & Read): Promise<AnalyzedSource<RepositoryReport>[]> {
	if (code === null) return [];
	const judgement = await judgeGithubRepository({
		repository,
		code,
		files: storage.applications.analysis.prompts.github.repositories.repository.files(
			applicationId,
			repository.name,
		),
	});
	const report: RepositoryReport = {
		name: repository.name,
		url: repository.url,
		summary: code.summary,
		conventional: conventionalCommits(code.commits),
		commits: code.commitCount,
		answers: judgement.answers,
		prompt: judgement.prompt,
	};
	return [{ report, requests: spentOn("github-repository", judgement) }];
}

/** A GitHub with nothing to report, and nothing spent: none given, or none we could read. */
function buildSkipped(skipped: NonNullable<GithubReport["skipped"]>): AnalyzedSource<GithubReport> {
	return {
		report: { skipped, activity: null, pick: null, repositories: [], openSource: null },
		requests: [],
	};
}
