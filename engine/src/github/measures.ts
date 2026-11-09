import type { ConventionalCommits, GithubActivity, OpenSourceLevel } from "@xhire/db/schemas";

import {
	CONVENTIONAL_ALL_SHARE,
	CONVENTIONAL_MOST_SHARE,
	DAILY_DAYS_PER_WEEK,
	DAYS_PER_MONTH,
	DAYS_PER_WEEK,
	HALF_YEAR_DAYS,
	MIN_CONVENTIONAL_COMMITS,
	REGULAR_MERGED_PULL_REQUESTS,
	STEADY_SHARE,
	YEAR_DAYS,
} from "@/github/criteria";
import type { ContributionDay, OpenSource } from "@/github/profile";
import type { Commit } from "@/github/repository";

/**
 * What our own code measures on a GitHub: no model, so the same profile always gives the same
 * levels. Pure and deterministic, so the workflow computes them itself. Every threshold is in
 * criteria.ts.
 */

/** Their activity over the last year and over its last half. */
export function measureContributionActivity(calendar: readonly ContributionDay[]): {
	year: GithubActivity;
	halfYear: GithubActivity;
} {
	return {
		year: measureWindowActivity(calendar, YEAR_DAYS),
		halfYear: measureWindowActivity(calendar, HALF_YEAR_DAYS),
	};
}

/**
 * Their activity over the calendar's last `days`, the newest last:
 *
 *   none     no contribution at all
 *   daily    on average, DAILY_DAYS_PER_WEEK active days a week or more: 5 weekdays is daily
 *   weekly   active in STEADY_SHARE of the weeks or more: 3 of every 4
 *   monthly  active in STEADY_SHARE of the months or more
 *   rare     anything less: 300 contributions on 3 days of the year is rare
 */
export function measureWindowActivity(
	calendar: readonly ContributionDay[],
	days: number,
): GithubActivity {
	const window = calendar.slice(-days);
	const activeDays = window.filter(active).length;
	const contributions = window.reduce((total, { count }) => total + count, 0);
	return { level: level(window, activeDays), activeDays, contributions };
}

function level(window: readonly ContributionDay[], activeDays: number): GithubActivity["level"] {
	if (activeDays === 0) return "none";
	if (activeDays / (window.length / DAYS_PER_WEEK) >= DAILY_DAYS_PER_WEEK) return "daily";
	if (activeShare(periods(window, DAYS_PER_WEEK)) >= STEADY_SHARE) return "weekly";
	if (activeShare(periods(window, DAYS_PER_MONTH)) >= STEADY_SHARE) return "monthly";
	return "rare";
}

function active({ count }: ContributionDay): boolean {
	return count > 0;
}

/**
 * The window cut into periods of `size` days from its newest day back; a partial period left
 * at the oldest end is dropped. 365 days are 52 weeks, the oldest day left out.
 */
function periods(window: readonly ContributionDay[], size: number): ContributionDay[][] {
	const count = Math.floor(window.length / size);
	return Array.from({ length: count }, (_, index) => {
		const end = window.length - index * size;
		return window.slice(end - size, end);
	});
}

/** The share of the periods with at least one contribution; none of none is 0. */
function activeShare(all: readonly ContributionDay[][]): number {
	if (all.length === 0) return 0;
	return all.filter((period) => period.some(active)).length / all.length;
}

/**
 * How far their work reached others' public repositories:
 *
 *   regular     REGULAR_MERGED_PULL_REQUESTS merged pull requests or more
 *   occasional  1 merged, up to that
 *   unmerged    issues, or pull requests none of which was merged
 *   none        nothing
 */
export function openSourceLevel({
	pullRequestCount,
	mergedCount,
	issueCount,
}: OpenSource): OpenSourceLevel {
	if (mergedCount >= REGULAR_MERGED_PULL_REQUESTS) return "regular";
	if (mergedCount > 0) return "occasional";
	if (pullRequestCount > 0 || issueCount > 0) return "unmerged";
	return "none";
}

/**
 * A Conventional Commits headline, with the types its common configuration takes:
 * "feat: accept refunds", "fix(api)!: refuse a negative amount". "Fix typo" and
 * "feature: x" are not.
 */
const CONVENTIONAL =
	/^(?:build|chore|ci|docs|feat|fix|perf|refactor|revert|style|test)(?:\([^()\n]+\))?!?: \S/u;

/**
 * A merge Git or GitHub wrote, not the candidate: measured neither way. "Merge pull request
 * #12 from …", "Merge branch 'main' into …", "Merge tag 'v6.1' of …".
 */
const MERGE = /^Merge (?:pull request|branch|remote-tracking branch|tag)\b/u;

/**
 * How many of their commits follow Conventional Commits, merges left out:
 *
 *   too-few  fewer than MIN_CONVENTIONAL_COMMITS to tell
 *   none     not one
 *   some     under CONVENTIONAL_MOST_SHARE: 4 of 10
 *   most     from CONVENTIONAL_MOST_SHARE: 5 of 10
 *   all      from CONVENTIONAL_ALL_SHARE: 9 of 10
 */
export function conventionalCommits(commits: readonly Commit[]): ConventionalCommits {
	const measured = commits.filter(({ headline }) => !MERGE.test(headline));
	const conventional = measured.filter(({ headline }) => CONVENTIONAL.test(headline)).length;
	return {
		level: conventionLevel(conventional, measured.length),
		commits: measured.length,
		conventional,
	};
}

function conventionLevel(conventional: number, commits: number): ConventionalCommits["level"] {
	if (commits < MIN_CONVENTIONAL_COMMITS) return "too-few";
	if (conventional === 0) return "none";
	const share = conventional / commits;
	if (share >= CONVENTIONAL_ALL_SHARE) return "all";
	if (share >= CONVENTIONAL_MOST_SHARE) return "most";
	return "some";
}
