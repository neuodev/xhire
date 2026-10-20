import type { GithubReport } from "@xhire/db/schemas";

import type { Applicant } from "@/activities/application";
import { activities, conventionalCommits, openSourceLevel } from "@/github/facts";
import type { GithubProfile, Repository } from "@/github/profile";
import { picked } from "@/github/questions";
import type { RepositoryCode } from "@/github/repository";
import { promptKey } from "@/screening/prompts";
import { type Screened, spentOn } from "@/screening/screened";
import {
	judgeGithubPullRequests,
	judgeGithubRepository,
	pickGithubRepositories,
	readGithubProfile,
	readGithubRepository,
} from "@/workflows/application/activities";

/**
 * Screening the candidate's GitHub: the activities read it and ask Clef about it; the workflow
 * measures the levels itself, as they are pure, and picks from Clef's answers. Nothing is
 * scored: the report holds Clef's answers and the levels, and the requests Clef took go beside
 * it, to record what they cost: the pick, the pull requests, and one a picked repository.
 *
 *   no GitHub given            → silence: no-github
 *   a username naming no user  → silence: unreadable
 *   otherwise                  → Clef picks the repositories and labels the pull requests,
 *                                side by side; then each picked repository is read closely,
 *                                one at a time, and all are judged at once
 */
export async function screenGithub({
	applicationId,
	brief,
	github,
}: Applicant): Promise<Screened<GithubReport>> {
	if (github === null) return silenced("no-github");
	const profile = await readGithubProfile(github);
	if (profile === null) return silenced("unreadable");

	const { pullRequests } = profile.openSource;
	const [pick, kinds] = await Promise.all([
		pickGithubRepositories({
			brief,
			repositories: profile.repositories,
			prompt: promptKey(applicationId, "github", "pick"),
		}),
		judgeGithubPullRequests({
			pullRequests,
			prompt: promptKey(applicationId, "github", "pull-requests"),
		}),
	]);
	// One repository read at a time: GitHub asks API clients not to send it requests at once, and
	// its secondary rate limits stop those that burst (each read is three requests). The judging
	// asks Clef, not GitHub, so all of it goes at once after.
	const read: Read[] = [];
	for (const repository of picked(profile.repositories, pick.answers))
		read.push({ repository, code: await readCode(profile, repository) });
	const judged = await Promise.all(read.map((each) => judge({ applicationId, ...each })));
	const repositories = judged.flat();

	const report: GithubReport = {
		silence: null,
		activity: activities(profile.calendar),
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
	const spent = [
		...spentOn("github-pick", pick),
		...spentOn("github-pull-requests", kinds),
		...repositories.flatMap((repository) => repository.spent),
	];
	return { report, spent };
}

/** A repository's report, as GitHub's report holds it. */
type RepositoryReport = GithubReport["repositories"][number];

/** A picked repository and its code, read closely; null when it is gone or empty since listed. */
type Read = { repository: Repository; code: RepositoryCode | null };

/** A picked repository's code, read closely (readGithubRepository). */
function readCode(profile: GithubProfile, repository: Repository): Promise<RepositoryCode | null> {
	return readGithubRepository({
		owner: profile.username,
		name: repository.name,
		author: profile.id,
		pushedAt: repository.pushedAt,
	});
}

/** A picked repository judged from its code, and what Clef read for it; none without code. */
async function judge({
	applicationId,
	repository,
	code,
}: {
	applicationId: string;
} & Read): Promise<Screened<RepositoryReport>[]> {
	if (code === null) return [];
	const judgement = await judgeGithubRepository({
		repository,
		code,
		prompt: promptKey(applicationId, "github", "repositories", repository.name),
	});
	const report: RepositoryReport = {
		name: repository.name,
		url: repository.url,
		facts: code.facts,
		conventional: conventionalCommits(code.commits),
		commits: code.commitCount,
		answers: judgement.answers,
		prompt: judgement.prompt,
	};
	return [{ report, spent: spentOn("github-repository", judgement) }];
}

/** A GitHub with nothing to report, and nothing spent: none given, or none we could read. */
function silenced(silence: NonNullable<GithubReport["silence"]>): Screened<GithubReport> {
	return {
		report: { silence, activity: null, pick: null, repositories: [], openSource: null },
		spent: [],
	};
}
