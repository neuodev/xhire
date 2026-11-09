import { prompt, render, section } from "@xhire/common";
import {
	COMMIT_WINDOW_YEARS,
	MAX_TREE_PATHS,
	PULL_REQUEST_BODY_CHARACTERS,
	SOURCE_CHARACTERS,
	TEST_CHARACTERS,
} from "@/github/criteria";
import type { PullRequest, Repository } from "@/github/profile";
import type { Commit, FileText, RepositoryCode } from "@/github/repository";
import { buildJobValues, type JobBrief, jobSection } from "@/shared/job";
import { truncateNullable } from "@/shared/text";

/**
 * The texts Clef reads about a GitHub (its "state"), with the questions in questions.ts:
 *
 *   pickState        the job, then every repository they own, numbered to match the pick
 *                    questions, each with the opening of its README: 64 came to 34K tokens.
 *   repositoryState  one repository read closely: its details, tree, README, manifests,
 *                    their commits, and samples of its source and test files: at most some
 *                    40K tokens.
 *   pullRequestsState  their latest pull requests to others' repositories, numbered to match
 *                    the kind questions, each with its description: at most some 15K tokens.
 *
 * All stay inside Clef's 64K-token context; github/criteria.ts has the measures.
 */

/** The date part of an ISO timestamp: "2026-10-16" of "2026-10-16T09:30:00.000Z". */
const ISO_DATE_LENGTH = "2026-10-16".length;

/** A time in ms since the epoch as its day: "2026-10-16". */
export const day = render.custom((at: number) =>
	new Date(at).toISOString().slice(0, ISO_DATE_LENGTH),
);

/** A list as "TypeScript, CSS"; "(none)" for an empty one. */
const list = render.array<string>(undefined, "(none)", ", ");

/**
 * What GitHub lists of a repository, untitled, for both texts to hold:
 *   Description: Double-entry bookkeeping for small shops
 *   Languages: TypeScript, CSS
 *   …
 */
const details = section({
	body: `
		Description: {description}
		Languages: {languages}
		Topics: {topics}
		Homepage: {homepage}
		Stars: {stars}, forks: {forks}
		Created {createdAt}, last pushed {pushedAt}
		Archived: {archived}
		Template: {template}
	`,
	variables: {
		description: render.optionalString("(none)"),
		languages: list,
		topics: list,
		homepage: render.optionalString("(none)"),
		stars: render.number(),
		forks: render.number(),
		createdAt: day,
		pushedAt: day,
		archived: render.boolean("yes, read-only and no longer worked on", "no"),
		template: render.boolean("yes, others generate repositories from it", "no"),
	},
});

/**
 *   ## Repository 1: ledger
 *
 *   Description: Double-entry bookkeeping for small shops
 *   …
 *   README, its opening:
 *   # Ledger …
 */
const listed = section({
	level: 2,
	title: "Repository {n}: {name}",
	body: `
		{details}

		README, its opening:
		{readme}
	`,
	variables: {
		n: render.number(),
		name: render.string(),
		details,
		readme: render.optionalString("(none)"),
	},
});

const repositories = section({
	title: "Candidate's GitHub repositories",
	body: `
		The public repositories the candidate owns, forks left out, the latest pushed first.

		{repositories}
	`,
	variables: { repositories: render.array(listed, "(none)", "\n\n") },
});

/** The text to pick repositories by, which questions.ts's pickQuestions are about. */
export const pickPrompt = prompt(jobSection, repositories);

/**
 *   pickState({ brief, repositories }) →
 *     # Job
 *     The job the candidate applied to. Role: Backend Engineer …
 *     # Candidate's GitHub repositories
 *     The public repositories the candidate owns … ## Repository 1: ledger …
 */
export function pickState({
	brief,
	repositories: all,
}: {
	brief: JobBrief;
	repositories: readonly Repository[];
}): string {
	return pickPrompt.render({
		...buildJobValues(brief),
		repositories: all.map((item, index) => ({
			n: index + 1,
			name: item.name,
			details: item,
			readme: item.readme,
		})),
	});
}

const overview = section({
	title: "Repository: {name}",
	body: "{details}",
	variables: { name: render.string(), details },
});

/** A repository's tree: what it says of how the repository is kept, then its own files' paths. */
export const tree = section({
	id: "tree",
	title: "Tree",
	body: `
		{files} files of their own, dependencies and build output left out{truncated}: {sourceFiles} source, {testFiles} test, {docsFiles} docs.
		CI: {ci}
		Files that look like committed secrets (their contents not read): {secrets}
		Dependencies kept up to date by Dependabot or Renovate: {dependencyUpdates}
		Security policy (SECURITY.md): {securityPolicy}

		Its files, the shallowest first, at most ${MAX_TREE_PATHS}:
		{paths}
	`,
	variables: {
		files: render.number(),
		truncated: render.boolean(" (at least: GitHub cut the tree)", ""),
		sourceFiles: render.number(),
		testFiles: render.number(),
		docsFiles: render.number(),
		ci: list,
		secrets: list,
		dependencyUpdates: render.boolean("yes", "no"),
		securityPolicy: render.boolean("yes", "no"),
		paths: render.array<string>(undefined, "(none)"),
	},
});

const readme = section({
	id: "readme",
	title: "README",
	body: "{readmeText}",
	variables: { readmeText: render.optionalString("(none)") },
});

/** A file read, under its path: `## src/api/refunds.ts`, then its text, fenced. */
const file = section({
	level: 2,
	title: "{path}",
	body: `
		\`\`\`
		{text}
		\`\`\`
	`,
	variables: { path: render.string(), text: render.string() },
});

/** Files read, each under its path, a blank line between. */
export const files = render.array<FileText, string>(file, "(none)", "\n\n");

const manifests = section({
	title: "Manifests",
	body: "{manifests}",
	variables: { manifests: files },
});

/** A commit's body, on the lines under its headline, indented; nothing without one. */
const commitBody = render.custom((body: string | null) => {
	if (body === null) return "";
	return `\n  ${body.replaceAll("\n", "\n  ")}`;
});

/** A commit's files changed; "?" when GitHub could not count them. */
const changed = render.custom((count: number | null) => (count === null ? "?" : String(count)));

/**
 *   - 2026-09-01, +20 −4 in 2 files: feat: accept refunds
 *     Cards and wallets.
 */
export const commit = section({
	body: "- {committedAt}, +{additions} −{deletions} in {changedFileCount} files: {headline}{body}",
	variables: {
		committedAt: day,
		additions: render.number(),
		deletions: render.number(),
		changedFileCount: changed,
		headline: render.string(),
		body: commitBody,
	},
});

const commits = section({
	id: "commits",
	title: "Their commits",
	body: `
		{commitCount} commits of theirs on its default branch in the ${COMMIT_WINDOW_YEARS} years before its last push; the latest, newest first, each with the lines it added and removed and the files it changed:

		{commits}
	`,
	variables: {
		commitCount: render.number(),
		commits: render.array<Commit, string>(commit, "(none)"),
	},
});

const sources = section({
	id: "sources",
	title: "Source files",
	body: `
		Its largest source files, one a folder, tests and configuration left out, each cut at ${SOURCE_CHARACTERS} characters:

		{sources}
	`,
	variables: { sources: files },
});

const tests = section({
	id: "tests",
	title: "Test files",
	body: `
		Its largest test files, one a folder, each cut at ${TEST_CHARACTERS} characters:

		{tests}
	`,
	variables: { tests: files },
});

/** The text of a repository read closely, which questions.ts's repositoryQuestions are about. */
export const repositoryPrompt = prompt(overview, tree, readme, manifests, commits, sources, tests);

/**
 *   repositoryState({ repository, code }) →
 *     # Repository: ledger
 *     Description: …
 *     # Tree
 *     42 files of their own …
 *     # README · # Manifests · # Their commits · # Source files · # Test files
 */
export function repositoryState({
	repository,
	code,
}: {
	/** What GitHub lists of it. */
	repository: Repository;
	/** What we read of it closely. */
	code: RepositoryCode;
}): string {
	return repositoryPrompt.render({
		name: repository.name,
		details: repository,
		...code.summary,
		paths: code.paths,
		readmeText: code.readme === null ? null : code.readme.text,
		manifests: code.manifests,
		commitCount: code.commitCount,
		commits: code.commits,
		sources: code.sources,
		tests: code.tests,
	});
}

/**
 *   ## Pull request 1: Fix the parser on empty input
 *
 *   Repository: acme/parser, 1500 stars
 *   State: merged, opened 2026-09-01
 *   Changed: +20 −4 in 2 files
 *
 *   Closes #12.
 */
const pullRequest = section({
	level: 2,
	title: "Pull request {n}: {title}",
	body: `
		Repository: {repository}, {stars} stars
		State: {state}, opened {createdAt}
		Changed: +{additions} −{deletions} in {files} files

		{body}
	`,
	variables: {
		n: render.number(),
		title: render.string(),
		repository: render.string(),
		stars: render.number(),
		state: render.string(),
		createdAt: day,
		additions: render.number(),
		deletions: render.number(),
		files: render.number(),
		body: render.optionalString("(no description)"),
	},
});

const pullRequests = section({
	id: "pull-requests",
	title: "Their pull requests",
	body: `
		The candidate's latest pull requests to public repositories they do not own, newest first, each description cut at ${PULL_REQUEST_BODY_CHARACTERS} characters.

		{pullRequests}
	`,
	variables: { pullRequests: render.array(pullRequest, "(none)", "\n\n") },
});

/** The text of their pull requests, which questions.ts's pullRequestQuestions are about. */
export const pullRequestsPrompt = prompt(pullRequests);

/**
 *   pullRequestsState({ pullRequests }) →
 *     # Their pull requests
 *     The candidate's latest pull requests … ## Pull request 1: Fix the parser on empty input …
 */
export function pullRequestsState({
	pullRequests: all,
}: {
	pullRequests: readonly PullRequest[];
}): string {
	return pullRequestsPrompt.render({
		// Each with its number, its description cut; the section reads only the fields it names.
		pullRequests: all.map((item, index) => ({
			...item,
			n: index + 1,
			body: truncateNullable({ text: item.body, max: PULL_REQUEST_BODY_CHARACTERS }),
		})),
	});
}
