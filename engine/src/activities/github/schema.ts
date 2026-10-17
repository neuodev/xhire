import { z } from "zod";

import {
	type ContributionDay,
	type Issue,
	type OpenSource,
	PULL_REQUEST_STATES,
	type PullRequest,
	type Repository,
} from "@/github/profile";

/**
 * GitHub's answers to the queries in queries.ts, parsed into what we read. GraphQL answers
 * exactly the fields a query asks for, so these are z.strictObject: a field we did not ask for
 * means the query and its schema drifted apart.
 */

/** An ISO time, "2026-10-14T15:06:25Z", in milliseconds since the epoch. */
const TimeSchema = z.iso.datetime({ offset: true }).transform((time) => Date.parse(time));

/** A list GraphQL wraps in a connection: { nodes: [...] }. */
function nodes<T extends z.ZodType>(schema: T) {
	return z.strictObject({ nodes: z.array(schema) });
}

const DaySchema = z
	.strictObject({ date: z.iso.date(), contributionCount: z.number().int().nonnegative() })
	.transform((day): ContributionDay => ({ date: day.date, count: day.contributionCount }));

const RepositorySchema = z.strictObject({
	name: z.string(),
	description: z.string().nullable(),
	url: z.url(),
	homepageUrl: z.string().nullable(),
	stargazerCount: z.number().int(),
	forkCount: z.number().int(),
	isArchived: z.boolean(),
	isTemplate: z.boolean(),
	isEmpty: z.boolean(),
	createdAt: TimeSchema,
	pushedAt: TimeSchema.nullable(),
	languages: nodes(z.strictObject({ name: z.string() })),
	repositoryTopics: nodes(z.strictObject({ topic: z.strictObject({ name: z.string() }) })),
});

/**
 * Its repositories, an empty one left out: it was never pushed to, so it holds nothing to
 * read. GitHub answers an unset description or homepage with null or "", both read as null.
 */
function repositories(items: z.infer<typeof RepositorySchema>[]): Repository[] {
	return items.flatMap((item) => {
		if (item.isEmpty || item.pushedAt === null) return [];
		return [
			{
				name: item.name,
				description: item.description || null,
				url: item.url,
				homepage: item.homepageUrl || null,
				stars: item.stargazerCount,
				forks: item.forkCount,
				archived: item.isArchived,
				template: item.isTemplate,
				languages: item.languages.nodes.map(({ name }) => name),
				topics: item.repositoryTopics.nodes.map(({ topic }) => topic.name),
				createdAt: item.createdAt,
				pushedAt: item.pushedAt,
			},
		];
	});
}

/** PROFILE's answer: the user, or null for a login that names none. */
export const ProfileDataSchema = z
	.strictObject({
		user: z
			.strictObject({
				login: z.string(),
				contributionsCollection: z.strictObject({
					contributionCalendar: z.strictObject({
						weeks: z.array(z.strictObject({ contributionDays: z.array(DaySchema) })),
					}),
				}),
				repositories: nodes(RepositorySchema),
			})
			.nullable(),
	})
	.transform(({ user }) => {
		if (user === null) return null;
		const { weeks } = user.contributionsCollection.contributionCalendar;
		return {
			username: user.login,
			calendar: weeks.flatMap(({ contributionDays }) => contributionDays),
			repositories: repositories(user.repositories.nodes),
		};
	});

/** "owner/name", as the search's repositories name themselves. */
const NamedSchema = z.strictObject({ nameWithOwner: z.string() });

const PullRequestSchema = z
	.strictObject({
		title: z.string(),
		body: z.string(),
		url: z.url(),
		state: z.enum(["OPEN", "CLOSED", "MERGED"]),
		createdAt: TimeSchema,
		additions: z.number().int(),
		deletions: z.number().int(),
		changedFiles: z.number().int(),
		repository: NamedSchema.extend({ stargazerCount: z.number().int() }),
	})
	.transform(
		(item): PullRequest => ({
			title: item.title,
			body: item.body.trim() || null,
			url: item.url,
			repository: item.repository.nameWithOwner,
			stars: item.repository.stargazerCount,
			state: z.enum(PULL_REQUEST_STATES).parse(item.state.toLowerCase()),
			createdAt: item.createdAt,
			additions: item.additions,
			deletions: item.deletions,
			files: item.changedFiles,
		}),
	);

const IssueSchema = z
	.strictObject({ title: z.string(), url: z.url(), createdAt: TimeSchema, repository: NamedSchema })
	.transform(
		(item): Issue => ({
			title: item.title,
			url: item.url,
			repository: item.repository.nameWithOwner,
			createdAt: item.createdAt,
		}),
	);

/** A search's results: how many match, and the first of them. */
function found<T extends z.ZodType>(schema: T) {
	return z.strictObject({ issueCount: z.number().int(), nodes: z.array(schema) });
}

/** OPEN_SOURCE's answer. */
export const OpenSourceDataSchema = z
	.strictObject({
		pullRequests: found(PullRequestSchema),
		merged: z.strictObject({ issueCount: z.number().int() }),
		issues: found(IssueSchema),
	})
	.transform(
		({ pullRequests, merged, issues }): OpenSource => ({
			pullRequests: pullRequests.nodes,
			pullRequestCount: pullRequests.issueCount,
			mergedCount: merged.issueCount,
			issues: issues.nodes,
			issueCount: issues.issueCount,
		}),
	);
