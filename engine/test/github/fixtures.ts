import type {
	ContributionDay,
	GithubProfile,
	OpenSource,
	PullRequest,
	Repository,
} from "@/github/profile";
import type { Commit, RepositoryCode, TreeSummary } from "@/github/repository";

/**
 * Builders for the GitHub tests: a contribution calendar drawn day by day, a repository, and
 * what a candidate gave to others' repositories, each overridable.
 */

/** The calendar's last day: 15 October 2026, UTC. */
const LAST_DAY = Date.UTC(2026, 9, 15);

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
		const daysAgo = CALENDAR_DAYS - 1 - index;
		const day = new Date(LAST_DAY - daysAgo * MS_PER_DAY);
		return { date: day.toISOString().slice(0, 10), count: count(daysAgo, day.getUTCDay()) };
	});
}

/** A TypeScript repository of Sara's, "ledger" unless overridden. */
export function repository(overrides: Partial<Repository> = {}): Repository {
	const name = overrides.name ?? "ledger";
	return {
		name,
		description: "Double-entry bookkeeping for small shops",
		url: `https://github.com/sara/${name}`,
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

/** Sara's ledger read closely: a README, a manifest, a source and a test file, two commits. */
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
 * Sara's GitHub: active on one day a week, one repository (ledger), and one merged pull
 * request to acme/parser.
 */
export function githubProfile(overrides: Partial<GithubProfile> = {}): GithubProfile {
	return {
		id: "U_sara",
		username: "sara",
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
