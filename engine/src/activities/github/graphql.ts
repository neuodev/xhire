import type { Arguments, Enum } from "@xhire/common";

/**
 * The part of GitHub's GraphQL schema the engine queries, declared by hand as Kysely's
 * `Database` interface is: the types, fields and arguments queries.ts uses, each as GitHub's
 * own schema declares it (@octokit/graphql-schema's schema.graphql), nullability included.
 * The query builder checks every query against it, and types its answer. A field declared
 * wrongly compiles, and GitHub refuses the query: add a field here, as the schema has it,
 * before querying it.
 */

/** GitHub's DateTime: an ISO time, "2026-10-14T15:06:25Z". */
type DateTime = string;

/** GitHub's Date: an ISO day, "2026-10-14". */
type IsoDate = string;

/** GitHub's URI: an absolute URL. */
type Uri = string;

/** GitHub's ID: an opaque node id, "R_kgDOJx…". */
type Id = string;

type OrderDirection = Enum<"ASC" | "DESC">;

export type GithubSchema = {
	Query: Query;
	Repository: Repository;
};

type Query = {
	__typename: "Query";
	user: Arguments<{ login: string }, User | null>;
	/** The nodes of these ids, in their order; null for one that is gone. */
	nodes: Arguments<{ ids: Id[] }, (Node | null)[]>;
	search: Arguments<
		{
			query: string;
			type: Enum<"DISCUSSION" | "ISSUE" | "REPOSITORY" | "USER">;
			first?: number;
			after?: string;
		},
		SearchResultItemConnection
	>;
};

/** An interface of some 250 types; these are the ones we read. */
type Node = Repository | User;

type User = {
	__typename: "User";
	login: string;
	contributionsCollection: Arguments<{ from?: DateTime; to?: DateTime }, ContributionsCollection>;
	repositories: Arguments<
		{
			first?: number;
			isFork?: boolean;
			ownerAffiliations?: (Enum<"COLLABORATOR" | "ORGANIZATION_MEMBER" | "OWNER"> | null)[];
			privacy?: Enum<"PRIVATE" | "PUBLIC">;
			orderBy?: {
				field: Enum<"CREATED_AT" | "NAME" | "PUSHED_AT" | "STARGAZERS" | "UPDATED_AT">;
				direction: OrderDirection;
			};
		},
		RepositoryConnection
	>;
};

type ContributionsCollection = {
	__typename: "ContributionsCollection";
	contributionCalendar: ContributionCalendar;
};

type ContributionCalendar = {
	__typename: "ContributionCalendar";
	weeks: ContributionCalendarWeek[];
};

type ContributionCalendarWeek = {
	__typename: "ContributionCalendarWeek";
	contributionDays: ContributionCalendarDay[];
};

type ContributionCalendarDay = {
	__typename: "ContributionCalendarDay";
	date: IsoDate;
	contributionCount: number;
};

type RepositoryConnection = {
	__typename: "RepositoryConnection";
	nodes: (Repository | null)[] | null;
};

type Repository = {
	__typename: "Repository";
	id: Id;
	name: string;
	/** "owner/name". */
	nameWithOwner: string;
	description: string | null;
	url: Uri;
	homepageUrl: Uri | null;
	stargazerCount: number;
	forkCount: number;
	isArchived: boolean;
	isTemplate: boolean;
	isEmpty: boolean;
	createdAt: DateTime;
	pushedAt: DateTime | null;
	languages: Arguments<
		{ first?: number; orderBy?: { field: Enum<"SIZE">; direction: OrderDirection } },
		LanguageConnection | null
	>;
	repositoryTopics: Arguments<{ first?: number }, RepositoryTopicConnection>;
	/** What an expression names in its git history: "HEAD:README.md", a file on its branch. */
	object: Arguments<{ expression?: string; oid?: string }, GitObject | null>;
};

type LanguageConnection = { __typename: "LanguageConnection"; nodes: (Language | null)[] | null };

type Language = { __typename: "Language"; name: string };

type RepositoryTopicConnection = {
	__typename: "RepositoryTopicConnection";
	nodes: (RepositoryTopic | null)[] | null;
};

type RepositoryTopic = { __typename: "RepositoryTopic"; topic: Topic };

type Topic = { __typename: "Topic"; name: string };

/** An interface of four types: a file (Blob), a folder (Tree), a commit, or a tag. */
type GitObject = Blob | Tree | Commit | Tag;

type Blob = {
	__typename: "Blob";
	oid: string;
	/** Null for a binary file. */
	text: string | null;
	byteSize: number;
	isBinary: boolean | null;
};

type Tree = { __typename: "Tree"; oid: string };

type Commit = { __typename: "Commit"; oid: string };

type Tag = { __typename: "Tag"; oid: string };

type SearchResultItemConnection = {
	__typename: "SearchResultItemConnection";
	/** How many match, beyond the ones answered. */
	issueCount: number;
	nodes: (SearchResultItem | null)[] | null;
};

/** A union of eight types; the ones we do not read select nothing. */
type SearchResultItem =
	| Issue
	| PullRequest
	| Repository
	| User
	| { __typename: "App" }
	| { __typename: "Discussion" }
	| { __typename: "MarketplaceListing" }
	| { __typename: "Organization" };

type PullRequest = {
	__typename: "PullRequest";
	title: string;
	/** "" when it has no description. */
	body: string;
	url: Uri;
	state: Enum<"CLOSED" | "MERGED" | "OPEN">;
	createdAt: DateTime;
	additions: number;
	deletions: number;
	changedFiles: number;
	repository: Repository;
};

type Issue = {
	__typename: "Issue";
	title: string;
	url: Uri;
	createdAt: DateTime;
	repository: Repository;
};
