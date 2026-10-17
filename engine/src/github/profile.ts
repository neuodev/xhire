/**
 * What we read of a candidate's public GitHub: their contributions over the last year, the
 * repositories they own, and what they gave to others' repositories. Plain data: the activity
 * parses into these, the workflow passes them on, and the questions and categories read them.
 * No zod here, so the workflow bundle stays small. Times are milliseconds since the epoch.
 */

import type { PULL_REQUEST_STATES } from "@xhire/db/schemas";

/** One day of the contribution calendar: "2026-10-16", and how many contributions it holds. */
export type ContributionDay = { date: string; count: number };

/** A public repository they own; forks and empty repositories are left out. */
export type Repository = {
	name: string;
	description: string | null;
	url: string;
	/** Where it is deployed or documented, as its owner set it; null when unset. */
	homepage: string | null;
	stars: number;
	forks: number;
	archived: boolean;
	/** Whether it is a template others generate repositories from. */
	template: boolean;
	/** Its languages, the most code first: ["TypeScript", "CSS"]. */
	languages: string[];
	topics: string[];
	createdAt: number;
	pushedAt: number;
	/**
	 * The opening of its README, at most README_OPENING_CHARACTERS (github/criteria.ts): what
	 * Clef reads to pick the repositories worth a closer look. Null when there is none at its
	 * root named README.md or readme.md.
	 */
	readme: string | null;
};

/** GitHub's states of a pull request, as our values: the report's (@xhire/db's). */
export type PullRequestState = (typeof PULL_REQUEST_STATES)[number];

/** A pull request they opened on a public repository someone else owns. */
export type PullRequest = {
	title: string;
	/** Its description; null when they wrote none. */
	body: string | null;
	url: string;
	/** The repository it was opened on: "owner/name". */
	repository: string;
	/** That repository's stars. */
	stars: number;
	state: PullRequestState;
	createdAt: number;
	/** Lines added and removed, and files changed. */
	additions: number;
	deletions: number;
	files: number;
};

/** An issue they opened on a public repository someone else owns. */
export type Issue = {
	title: string;
	url: string;
	/** "owner/name". */
	repository: string;
	createdAt: number;
};

/**
 * What they gave to others' public repositories: their latest pull requests and issues, at most
 * MAX_PULL_REQUESTS and MAX_ISSUES (github/criteria.ts), and how many there are in all.
 */
export type OpenSource = {
	pullRequests: PullRequest[];
	pullRequestCount: number;
	mergedCount: number;
	issues: Issue[];
	issueCount: number;
};

export type GithubProfile = {
	/** GitHub's node id for them, which their commits are matched to. */
	id: string;
	username: string;
	/** Every day of the last year, oldest first, private contributions counted when they share them. */
	calendar: ContributionDay[];
	/** At most MAX_REPOSITORIES (github/criteria.ts), the latest pushed first. */
	repositories: Repository[];
	openSource: OpenSource;
};
