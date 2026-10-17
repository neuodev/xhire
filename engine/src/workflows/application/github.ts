import type { GithubReport } from "@xhire/db/schemas";

import type { Applicant } from "@/activities/application";
import { activities, conventionalCommits, openSourceLevel } from "@/github/facts";
import type { GithubProfile, Repository } from "@/github/profile";
import { picked } from "@/github/questions";
import { promptKey } from "@/screening/prompts";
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
 * scored: the report holds Clef's answers and the levels.
 *
 *   no GitHub given            → silence: no-github
 *   a username naming no user  → silence: unreadable
 *   otherwise                  → Clef picks the repositories and labels the pull requests,
 *                                side by side; then each picked repository is read closely
 *                                and judged, all at once
 */
export async function screenGithub({
	applicationId,
	brief,
	github,
}: Applicant): Promise<GithubReport> {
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
	const repositories = await Promise.all(
		picked(profile.repositories, pick.answers).map((repository) =>
			closely({ applicationId, profile, repository }),
		),
	);

	return {
		silence: null,
		activity: activities(profile.calendar),
		pick: { repositories: profile.repositories.map(({ name }) => name), ...pick },
		repositories: repositories.flat(),
		openSource: {
			level: openSourceLevel(profile.openSource),
			pullRequestCount: profile.openSource.pullRequestCount,
			mergedCount: profile.openSource.mergedCount,
			issueCount: profile.openSource.issueCount,
			// Their descriptions are in what Clef read.
			pullRequests: pullRequests.map(({ body: _, ...pullRequest }) => pullRequest),
			issues: profile.openSource.issues,
			...kinds,
		},
	};
}

/**
 * A picked repository read closely and judged: its report, or none when it is gone or empty
 * since it was listed.
 */
async function closely({
	applicationId,
	profile,
	repository,
}: {
	applicationId: string;
	profile: GithubProfile;
	repository: Repository;
}): Promise<GithubReport["repositories"]> {
	const code = await readGithubRepository({
		owner: profile.username,
		name: repository.name,
		author: profile.id,
		pushedAt: repository.pushedAt,
	});
	if (code === null) return [];
	const judgement = await judgeGithubRepository({
		repository,
		code,
		prompt: promptKey(applicationId, "github", "repositories", repository.name),
	});
	return [
		{
			name: repository.name,
			url: repository.url,
			facts: code.facts,
			conventional: conventionalCommits(code.commits),
			commits: code.commitCount,
			...judgement,
		},
	];
}

/** A GitHub with nothing to report: none given, or none we could read. */
function silenced(silence: NonNullable<GithubReport["silence"]>): GithubReport {
	return { silence, activity: null, pick: null, repositories: [], openSource: null };
}
