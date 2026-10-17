import { MAX_ISSUES, MAX_PULL_REQUESTS, MAX_REPOSITORIES } from "@/github/criteria";

/**
 * The GraphQL queries the GitHub activities send (clients/github.ts), parsed by schema.ts. They
 * are two because one would be too slow: GitHub gives up on a query after 10 seconds, and the
 * profile with the searches took longer than that for an active account.
 */

/** A repository's languages we read, the most code first. */
const MAX_LANGUAGES = 5;

/** A repository's topics we read. */
const MAX_TOPICS = 10;

/**
 * The user: their contribution calendar for the last year, and the public repositories they
 * own, forks left out, the latest pushed first. `user` is null for a login that names no user,
 * an organisation's included.
 */
export const PROFILE = `query Profile($login: String!) {
	user(login: $login) {
		login
		contributionsCollection {
			contributionCalendar { weeks { contributionDays { date contributionCount } } }
		}
		repositories(
			first: ${MAX_REPOSITORIES}
			ownerAffiliations: OWNER
			isFork: false
			privacy: PUBLIC
			orderBy: { field: PUSHED_AT, direction: DESC }
		) {
			nodes {
				name description url homepageUrl stargazerCount forkCount
				isArchived isTemplate isEmpty createdAt pushedAt
				languages(first: ${MAX_LANGUAGES}, orderBy: { field: SIZE, direction: DESC }) {
					nodes { name }
				}
				repositoryTopics(first: ${MAX_TOPICS}) { nodes { topic { name } } }
			}
		}
	}
}`;

/**
 * What they gave to others: their latest pull requests and issues on public repositories they
 * do not own, and how many there are, merged pull requests counted on their own. The search
 * strings are searches(login).
 */
export const OPEN_SOURCE = `query OpenSource($pullRequests: String!, $merged: String!, $issues: String!) {
	pullRequests: search(query: $pullRequests, type: ISSUE, first: ${MAX_PULL_REQUESTS}) {
		issueCount
		nodes {
			... on PullRequest {
				title body url state createdAt additions deletions changedFiles
				repository { nameWithOwner stargazerCount }
			}
		}
	}
	merged: search(query: $merged, type: ISSUE) { issueCount }
	issues: search(query: $issues, type: ISSUE, first: ${MAX_ISSUES}) {
		issueCount
		nodes { ... on Issue { title url createdAt repository { nameWithOwner } } }
	}
}`;

/**
 * OPEN_SOURCE's search strings, in GitHub's search syntax: authored by them, on public
 * repositories owned by anyone else, the latest first.
 */
export function searches(login: string): Record<string, string> {
	const others = `author:${login} -user:${login} is:public`;
	return {
		pullRequests: `${others} type:pr sort:created-desc`,
		merged: `${others} type:pr is:merged`,
		issues: `${others} type:issue sort:created-desc`,
	};
}
