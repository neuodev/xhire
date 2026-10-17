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
 * GitHub's answers to the queries in queries.ts, parsed into what we read. The client checks
 * at compile time that each schema reads exactly what its query answers (clients/github.ts),
 * so these follow GitHub's schema closely: a list GitHub may answer null, or with null items,
 * is read as the items there are; an item of a type a query selects nothing on answers {},
 * and is left out. GraphQL answers exactly the fields a query asks for, so these are
 * z.strictObject.
 */

/** An ISO time, "2026-10-14T15:06:25Z", in milliseconds since the epoch. */
const TimeSchema = z.iso.datetime({ offset: true }).transform((time) => Date.parse(time));

/** The items that are there: none for a null list, and no null item. */
function present<T>(items: readonly (T | null)[] | null): T[] {
	if (items === null) return [];
	return items.filter((item): item is T => item !== null);
}

/** A connection's items, as GraphQL answers them: { nodes: [...] }, either possibly null. */
function nodes<T extends z.ZodType>(item: T) {
	return z
		.strictObject({ nodes: z.array(item.nullable()).nullable() })
		.transform(({ nodes: items }) => present(items));
}

/**
 * An item of a union or interface a query selects on for one type only: an item of another
 * type answers {}, read as null so `present` leaves it out.
 */
function only<T extends z.ZodType>(item: T) {
	return z.union([item, z.strictObject({}).transform(() => null)]);
}

const DaySchema = z
	.strictObject({ date: z.iso.date(), contributionCount: z.number().int().nonnegative() })
	.transform((day): ContributionDay => ({ date: day.date, count: day.contributionCount }));

/** A repository as PROFILE lists it, with its id: its README is read on its own (READMES). */
export type Listed = Omit<Repository, "readme"> & { id: string };

const RepositorySchema = z.strictObject({
	id: z.string(),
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
	/** Null when GitHub has not measured them. */
	languages: nodes(z.strictObject({ name: z.string() })).nullable(),
	repositoryTopics: nodes(z.strictObject({ topic: z.strictObject({ name: z.string() }) })),
});

/**
 * Its repositories, an empty one left out: it was never pushed to, so it holds nothing to
 * read. GitHub answers an unset description or homepage with null or "", both read as null.
 */
function repositories(items: z.output<typeof RepositorySchema>[]): Listed[] {
	return items.flatMap((item) => {
		if (item.isEmpty || item.pushedAt === null) return [];
		return [
			{
				id: item.id,
				name: item.name,
				description: item.description || null,
				url: item.url,
				homepage: item.homepageUrl || null,
				stars: item.stargazerCount,
				forks: item.forkCount,
				archived: item.isArchived,
				template: item.isTemplate,
				languages: languages(item.languages),
				topics: item.repositoryTopics.map(({ topic }) => topic.name),
				createdAt: item.createdAt,
				pushedAt: item.pushedAt,
			},
		];
	});
}

/** Its languages' names, the most code first; none when GitHub has not measured them. */
function languages(measured: { name: string }[] | null): string[] {
	if (measured === null) return [];
	return measured.map(({ name }) => name);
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
			repositories: repositories(user.repositories),
		};
	});

/**
 * A README, or what stands at its path: a file with its text (null when GitHub holds it as
 * binary), {} for anything else (a folder), or null for nothing there. Read as its text, or
 * null.
 */
const FileSchema = only(z.strictObject({ text: z.string().nullable() }))
	.nullable()
	.transform((file) => (file === null ? null : file.text));

/**
 * READMES's answer: each repository's README.md and readme.md, in the order of the ids; null
 * for a repository that is gone, read as having neither.
 */
export const ReadmesDataSchema = z
	.strictObject({
		nodes: z.array(only(z.strictObject({ upper: FileSchema, lower: FileSchema })).nullable()),
	})
	.transform(({ nodes: found }) =>
		found.map((readmes) => (readmes === null ? { upper: null, lower: null } : readmes)),
	);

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
		repository: z.strictObject({ nameWithOwner: z.string(), stargazerCount: z.number().int() }),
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
	.strictObject({
		title: z.string(),
		url: z.url(),
		createdAt: TimeSchema,
		repository: z.strictObject({ nameWithOwner: z.string() }),
	})
	.transform(
		(item): Issue => ({
			title: item.title,
			url: item.url,
			repository: item.repository.nameWithOwner,
			createdAt: item.createdAt,
		}),
	);

/** A search's results: how many match, and the first of them of the type it reads. */
function found<T extends z.ZodType>(item: T) {
	return z.strictObject({
		issueCount: z.number().int(),
		nodes: z
			.array(only(item).nullable())
			.nullable()
			.transform((items) => present(items)),
	});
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
