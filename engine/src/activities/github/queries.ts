import { gql } from "@xhire/common";

import type { GithubSchema } from "@/activities/github/graphql";
import { MAX_COMMITS, MAX_ISSUES, MAX_PULL_REQUESTS, MAX_REPOSITORIES } from "@/github/criteria";

/**
 * The GraphQL queries the GitHub activities send (clients/github.ts), built with
 * @xhire/common's query builder against our declaration of GitHub's schema (graphql.ts), and
 * parsed by schema.ts, whose schemas must read exactly what each query answers. They are
 * several because one would be too slow: GitHub gives up on a query after 10 seconds, and the
 * profile with the searches, or with the READMEs, took longer than that for an active account.
 */

const github = gql.schema<GithubSchema>();

/** A repository's languages we read, the most code first. */
const MAX_LANGUAGES = 5;

/** A repository's topics we read. */
const MAX_TOPICS = 10;

/** What we read of a repository they own. */
const repository = github
	.fragment("Repository")
	.select(
		"id",
		"name",
		"description",
		"url",
		"homepageUrl",
		"stargazerCount",
		"forkCount",
		"isArchived",
		"isTemplate",
		"isEmpty",
		"createdAt",
		"pushedAt",
	)
	.field("languages", (languages) =>
		languages
			.args({
				first: MAX_LANGUAGES,
				orderBy: { field: gql.enum("SIZE"), direction: gql.enum("DESC") },
			})
			.field("nodes", (nodes) => nodes.select("name")),
	)
	.field("repositoryTopics", (topics) =>
		topics
			.args({ first: MAX_TOPICS })
			.field("nodes", (nodes) => nodes.field("topic", (topic) => topic.select("name"))),
	);

/**
 * The user: their contribution calendar for the last year, and the public repositories they
 * own, forks left out, the latest pushed first. `user` is null for a login that names no user,
 * an organisation's included.
 */
export const PROFILE = github
	.query("Profile")
	.variable("login", "String!")
	.field("user", (user) =>
		user
			.args({ login: gql.variable("login") })
			.select("id", "login")
			.field("contributionsCollection", (collection) =>
				collection.field("contributionCalendar", (calendar) =>
					calendar.field("weeks", (weeks) =>
						weeks.field("contributionDays", (days) => days.select("date", "contributionCount")),
					),
				),
			)
			.field("repositories", (repositories) =>
				repositories
					.args({
						first: MAX_REPOSITORIES,
						ownerAffiliations: [gql.enum("OWNER")],
						isFork: false,
						privacy: gql.enum("PUBLIC"),
						orderBy: { field: gql.enum("PUSHED_AT"), direction: gql.enum("DESC") },
					})
					.field("nodes", (nodes) => nodes.include(repository)),
			),
	);

/**
 * The repositories one README query reads. 64 in one query took GitHub 9 seconds for an
 * account with long READMEs, close to its 10-second limit; batches of 16, sent together,
 * take 4.
 */
export const README_BATCH = 16;

/**
 * The README at the root of repositories, by their ids, in their order: README.md as `upper`,
 * and readme.md as `lower`, each a file's text. A repository is null when it is gone (deleted
 * since PROFILE read it), and a README null when there is none.
 */
export const READMES = github
	.query("Readmes")
	.variable("ids", "[ID!]!")
	.field("nodes", (nodes) =>
		nodes.args({ ids: gql.variable("ids") }).on("Repository", (found) =>
			found
				.field("object", (object) =>
					object
						.as("upper")
						.args({ expression: "HEAD:README.md" })
						.on("Blob", (blob) => blob.select("text")),
				)
				.field("object", (object) =>
					object
						.as("lower")
						.args({ expression: "HEAD:readme.md" })
						.on("Blob", (blob) => blob.select("text")),
				),
		),
	);

/**
 * A repository's commits by one user ($author, their node id), on its default branch, since a
 * time ($since): the latest MAX_COMMITS, and how many there are. `repository` is null when it
 * is gone, and `defaultBranchRef` when it is empty.
 *
 * $since bounds GitHub's search through the history: unbounded, it gave up after 10 seconds
 * on torvalds/linux's 1.3 million commits; two years of them took 4.
 */
export const COMMITS = github
	.query("Commits")
	.variable("owner", "String!")
	.variable("name", "String!")
	.variable("author", "ID!")
	.variable("since", "GitTimestamp!")
	.field("repository", (repository) =>
		repository
			.args({ owner: gql.variable("owner"), name: gql.variable("name") })
			.field("defaultBranchRef", (branch) =>
				branch.field("target", (target) =>
					target.on("Commit", (head) =>
						head.field("history", (history) =>
							history
								.args({
									first: MAX_COMMITS,
									author: { id: gql.variable("author") },
									since: gql.variable("since"),
								})
								.select("totalCount")
								.field("nodes", (nodes) =>
									nodes.select(
										"message",
										"committedDate",
										"additions",
										"deletions",
										"changedFilesIfAvailable",
									),
								),
						),
					),
				),
			),
	);

/** The alias a file answers under in files(): f0 for the first. */
export function fileAlias(index: number): string {
	return `f${index}`;
}

/**
 * Files of a repository's default branch, by path: each a file's text, under fileAlias of its
 * index. `repository` is null when it is gone, a file null when it is not there.
 *
 *   files(["README.md", "src/index.ts"]) → query Files($owner: String!, $name: String!) {
 *     repository(owner: $owner, name: $name) {
 *       f0: object(expression: "HEAD:README.md") { ... on Blob { text } }
 *       f1: object(expression: "HEAD:src/index.ts") { ... on Blob { text } }
 *     }
 *   }
 */
export function files(paths: readonly string[]) {
	const aliased = Object.fromEntries(paths.map((path, index) => [fileAlias(index), path]));
	return github
		.query("Files")
		.variable("owner", "String!")
		.variable("name", "String!")
		.field("repository", (repository) =>
			repository
				.args({ owner: gql.variable("owner"), name: gql.variable("name") })
				.fields("object", aliased, (object, path) =>
					object.args({ expression: `HEAD:${path}` }).on("Blob", (blob) => blob.select("text")),
				),
		);
}

/**
 * What they gave to others: their latest pull requests and issues on public repositories they
 * do not own, and how many there are, merged pull requests counted on their own. The search
 * strings are searches(login).
 */
export const OPEN_SOURCE = github
	.query("OpenSource")
	.variable("pullRequests", "String!")
	.variable("merged", "String!")
	.variable("issues", "String!")
	.field("search", (search) =>
		search
			.as("pullRequests")
			.args({
				query: gql.variable("pullRequests"),
				type: gql.enum("ISSUE"),
				first: MAX_PULL_REQUESTS,
			})
			.select("issueCount")
			.field("nodes", (nodes) =>
				nodes.on("PullRequest", (found) =>
					found
						.select(
							"title",
							"body",
							"url",
							"state",
							"createdAt",
							"additions",
							"deletions",
							"changedFiles",
						)
						.field("repository", (repository) =>
							repository.select("nameWithOwner", "stargazerCount"),
						),
				),
			),
	)
	.field("search", (search) =>
		search
			.as("merged")
			.args({ query: gql.variable("merged"), type: gql.enum("ISSUE") })
			.select("issueCount"),
	)
	.field("search", (search) =>
		search
			.as("issues")
			.args({ query: gql.variable("issues"), type: gql.enum("ISSUE"), first: MAX_ISSUES })
			.select("issueCount")
			.field("nodes", (nodes) =>
				nodes.on("Issue", (found) =>
					found
						.select("title", "url", "createdAt")
						.field("repository", (repository) => repository.select("nameWithOwner")),
				),
			),
	);

/**
 * OPEN_SOURCE's search strings, in GitHub's search syntax: authored by them, on public
 * repositories owned by anyone else, the latest first.
 */
export function searches(login: string) {
	const others = `author:${login} -user:${login} is:public`;
	return {
		pullRequests: `${others} type:pr sort:created-desc`,
		merged: `${others} type:pr is:merged`,
		issues: `${others} type:issue sort:created-desc`,
	};
}
