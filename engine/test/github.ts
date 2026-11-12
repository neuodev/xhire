/**
 * GitHub, for tests: its GraphQL and REST APIs stood in for at `fetch`, and builders for what the
 * engine reads from them.
 *
 * The stand-in answers each query with the data the test gives for the query's operation
 * (`query Profile(…)` → `data.Profile`), and records each request, parsed, so a test reads what
 * was asked. Data may follow the request: a function of the query's variables.
 *
 *   const requests = mockGithub({ Profile: { user: null } });
 *   await readGithubProfile("galal");
 *   requests.at(0)?.variables   // { login: "galal" }
 *
 * The data is GitHub's, as its schema shapes it, untyped: a test may give data in a shape we
 * do not read, to see it refused. A test that stands in for other services too answers GitHub's
 * requests itself with `githubResponse`, telling them apart with `isGithub`.
 *
 * The builders make a contribution calendar drawn day by day, a repository, and what a candidate
 * gave to others' repositories, each overridable.
 */
import { vi } from "vitest";
import { z } from "zod";

import type {
	ContributionDay,
	GithubProfile,
	OpenSource,
	PullRequest,
	Repository,
} from "@/github/profile";
import type { Commit, RepositoryCode, TreeSummary } from "@/github/repository";

/** A variable's value, as our queries declare them (queries.ts): a string, or a list of them. */
const VariableSchema = z.union([z.string(), z.array(z.string())]);

/** A request to GitHub's GraphQL API as the client sends it (clients/github.ts). */
export const GithubRequestSchema = z.strictObject({
	/** The query's text, which names its operation. */
	query: z.string(),
	/** What the query was given, by the variable's name. */
	variables: z.record(z.string(), VariableSchema),
});

/** A request to GitHub's GraphQL API, parsed. */
export type GithubRequest = z.infer<typeof GithubRequestSchema>;

/** A request's variables: { login: "galal" }, { ids: ["R_1", "R_2"] }. */
export type GithubVariables = GithubRequest["variables"];

/**
 * Data for each operation, by its name: { Profile: { user: … } }; or, for data that follows
 * the request, a function of its variables: { Readmes: (variables) => … }.
 */
export type GithubData = Record<string, unknown>;

/** Whether a request goes to GitHub's GraphQL API. */
export function isGithub(url: string): boolean {
	return url === "https://api.github.com/graphql";
}

/** The operation a query names: "Profile" for `query Profile($login: String!) { … }`. */
function operation(query: string): string {
	const name = /^\s*query\s+(\w+)/u.exec(query)?.at(1);
	if (name === undefined) throw new Error(`The query names no operation: ${query.slice(0, 80)}`);
	return name;
}

/**
 * GitHub's response to a request's body, and the request parsed: the operation's data, or a
 * failure of the test for an operation it gave no data for.
 */
export function githubResponse(
	body: unknown,
	data: GithubData,
): { request: GithubRequest; response: Response } {
	const request = GithubRequestSchema.parse(body);
	const name = operation(request.query);
	if (!Object.hasOwn(data, name)) throw new Error(`No data for GitHub's ${name} query`);
	const given = data[name];
	const answer = typeof given === "function" ? given(request.variables) : given;
	return { request, response: Response.json({ data: answer }) };
}

/**
 * REST answers by path, without the query string: { "/repos/galal/ledger/git/trees/HEAD": {…} }.
 * A body is answered with 200; a Response as it is, for a status such as 404.
 */
export type GithubRest = Record<string, unknown>;

/** Where GitHub's REST API lives. */
const REST = "https://api.github.com/";

/** The answer to a REST request, by its path; a path the test gave nothing for fails it. */
function restResponse(url: string, rest: GithubRest): Response {
	const path = new URL(url).pathname;
	if (!Object.hasOwn(rest, path)) throw new Error(`No answer for GitHub's ${path}`);
	const given = rest[path];
	if (given instanceof Response) return given;
	return Response.json(given);
}

/**
 * Stands in for GitHub on `fetch`: GraphQL as `data` says (see `githubResponse`), and the REST
 * API as `rest` says; any other request fails the test. Returns the GraphQL requests GitHub
 * got, parsed, which fill as they come. Undo it with vi.restoreAllMocks().
 */
export function mockGithub(data: GithubData, rest: GithubRest = {}): GithubRequest[] {
	const requests: GithubRequest[] = [];
	vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
		const url = String(input);
		/** A GraphQL request is parsed and recorded before it is answered. */
		if (isGithub(url)) {
			const { request, response } = githubResponse(JSON.parse(String(init?.body)), data);
			requests.push(request);
			return response;
		}
		if (url.startsWith(REST)) return restResponse(url, rest);
		throw new Error(`Unexpected request to ${url}`);
	});
	return requests;
}

/** The calendar's last day: 15 October 2026, UTC. */
const LAST_DAY = Date.UTC(2026, 9, 15);

/** Milliseconds in a day: 24 × 60 × 60 × 1000 = 86,400,000. */
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** As long as GitHub's calendar: 53 weeks, from the Sunday a year back to today. */
const CALENDAR_DAYS = 371;

/**
 * A calendar whose day `daysAgo` back from the last one (0 is the last day) holds
 * `count(daysAgo, weekday)` contributions; the weekday is 0 for Sunday. Oldest first, as
 * GitHub's.
 *
 *   calendar((daysAgo) => (daysAgo % 7 === 0 ? 1 : 0))   // one contribution a week
 */
export function calendar(count: (daysAgo: number, weekday: number) => number): ContributionDay[] {
	return Array.from({ length: CALENDAR_DAYS }, (_, index) => {
		/** Oldest first: index 0 → 371 − 1 − 0 = 370 days ago, index 370 → 0 days ago, the last day. */
		const daysAgo = CALENDAR_DAYS - 1 - index;
		const day = new Date(LAST_DAY - daysAgo * MS_PER_DAY);
		return { date: day.toISOString().slice(0, 10), count: count(daysAgo, day.getUTCDay()) };
	});
}

/** A TypeScript repository of Galal's, "ledger" unless overridden. */
export function repository(overrides: Partial<Repository> = {}): Repository {
	const name = overrides.name ?? "ledger";
	return {
		name,
		description: "Double-entry bookkeeping for small shops",
		url: `https://github.com/galal/${name}`,
		homepage: null,
		stars: 12,
		forks: 3,
		archived: false,
		template: false,
		languages: ["TypeScript", "CSS"],
		topics: ["accounting"],
		createdAt: Date.UTC(2025, 0, 10),
		pushedAt: Date.UTC(2026, 9, 1),
		readme: "# Ledger\n\nBookkeeping for small shops, with a REST API.",
		...overrides,
	};
}

/** A small commit of theirs, with this headline and no body. */
export function commit(headline: string, overrides: Partial<Commit> = {}): Commit {
	return {
		headline,
		body: null,
		committedAt: Date.UTC(2026, 8, 1),
		additions: 20,
		deletions: 4,
		changedFileCount: 2,
		...overrides,
	};
}

/** What ledger's tree says: 4 files, one source, one test, no CI, nothing on its security. */
export function treeSummary(overrides: Partial<TreeSummary> = {}): TreeSummary {
	return {
		files: 4,
		sourceFiles: 1,
		testFiles: 1,
		docsFiles: 0,
		ci: [],
		secrets: [],
		dependencyUpdates: false,
		securityPolicy: false,
		truncated: false,
		...overrides,
	};
}

/** Galal's ledger read closely: a README, a manifest, a source and a test file, two commits. */
export function code(overrides: Partial<RepositoryCode> = {}): RepositoryCode {
	return {
		name: "ledger",
		paths: ["README.md", "package.json", "src/refunds.ts", "test/refunds.test.ts"],
		summary: treeSummary(),
		readme: { path: "README.md", text: "# Ledger\n\nBookkeeping.", bytes: 22 },
		manifests: [{ path: "package.json", text: '{ "name": "ledger" }', bytes: 20 }],
		sources: [{ path: "src/refunds.ts", text: "export function refund() {}", bytes: 27 }],
		tests: [{ path: "test/refunds.test.ts", text: "test('refund')", bytes: 14 }],
		commits: [
			commit("feat: accept refunds", { body: "Cards and wallets." }),
			commit("fix: round down", { changedFileCount: null }),
		],
		commitCount: 12,
		...overrides,
	};
}

/** A merged fix of theirs to acme/parser, unless overridden. */
export function pullRequest(overrides: Partial<PullRequest> = {}): PullRequest {
	return {
		title: "Fix the parser on empty input",
		body: "Closes #12.",
		url: "https://github.com/acme/parser/pull/13",
		repository: "acme/parser",
		stars: 1500,
		state: "merged",
		createdAt: Date.UTC(2026, 8, 1),
		additions: 20,
		deletions: 4,
		files: 2,
		...overrides,
	};
}

/**
 * Galal's GitHub: active on one day a week, one repository (ledger), and one merged pull
 * request to acme/parser.
 */
export function githubProfile(overrides: Partial<GithubProfile> = {}): GithubProfile {
	return {
		id: "U_galal",
		username: "galal",
		calendar: calendar((daysAgo) => (daysAgo % 7 === 0 ? 1 : 0)),
		repositories: [repository()],
		openSource: openSource({ pullRequests: [pullRequest()], pullRequestCount: 1, mergedCount: 1 }),
		...overrides,
	};
}

/** Nothing given to others' repositories, unless overridden. */
export function openSource(overrides: Partial<OpenSource> = {}): OpenSource {
	return {
		pullRequests: [],
		pullRequestCount: 0,
		mergedCount: 0,
		issues: [],
		issueCount: 0,
		...overrides,
	};
}
