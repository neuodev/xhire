import { ApplicationFailure } from "@temporalio/activity";
import { localBucket } from "@test/bucket";
import { mockClef, tokens } from "@test/clef";
import { type GithubVariables, mockGithub } from "@test/github";
import { code, pullRequest, repository } from "@test/github/fixtures";
import { brief } from "@test/linkedin/fixtures";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import {
	judgeGithubPullRequests,
	judgeGithubRepository,
	pickGithubRepositories,
	readGithubProfile,
} from "@/activities/github";
import { README_BATCH } from "@/activities/github/queries";
import { PICK, README_OPENING_CHARACTERS } from "@/github/criteria";

/** A repository's node id, as these tests make them: R_ledger. */
function nodeId(name: string): string {
	return `R_${name}`;
}

/** A repository as GitHub's PROFILE query answers it, "ledger" unless overridden. */
function repositoryData(overrides: { name?: string } & Record<string, unknown> = {}) {
	const name = overrides.name ?? "ledger";
	return {
		id: nodeId(name),
		name,
		description: "Double-entry bookkeeping for small shops",
		url: "https://github.com/sara/ledger",
		homepageUrl: "https://ledger.example.com",
		stargazerCount: 12,
		forkCount: 3,
		isArchived: false,
		isTemplate: false,
		isEmpty: false,
		createdAt: "2025-01-10T09:00:00Z",
		pushedAt: "2026-10-01T18:30:00Z",
		languages: { nodes: [{ name: "TypeScript" }, { name: "CSS" }] },
		repositoryTopics: { nodes: [{ topic: { name: "accounting" } }] },
		...overrides,
	};
}

/** The PROFILE query's answer for "Sara", with these repositories. */
function profileData(repositories: unknown[] = [repositoryData()]) {
	return {
		user: {
			id: "U_sara",
			login: "Sara",
			contributionsCollection: {
				contributionCalendar: {
					weeks: [
						{
							contributionDays: [
								{ date: "2026-10-11", contributionCount: 0 },
								{ date: "2026-10-12", contributionCount: 4 },
							],
						},
						{ contributionDays: [{ date: "2026-10-18", contributionCount: 1 }] },
					],
				},
			},
			repositories: { nodes: repositories },
		},
	};
}

/** A pull request as GitHub's search answers it, overridable. */
function pullRequestData(overrides: object = {}) {
	return {
		title: "Fix the parser on empty input",
		body: "Closes #12.",
		url: "https://github.com/acme/parser/pull/13",
		state: "MERGED",
		createdAt: "2026-09-01T10:00:00Z",
		additions: 20,
		deletions: 4,
		changedFiles: 2,
		repository: { nameWithOwner: "acme/parser", stargazerCount: 1500 },
		...overrides,
	};
}

/** The OPEN_SOURCE query's answer: these pull requests, of 7 (5 merged), and one issue of 2. */
function openSourceData(pullRequests: object[] = [pullRequestData()]) {
	return {
		pullRequests: { issueCount: 7, nodes: pullRequests },
		merged: { issueCount: 5 },
		issues: {
			issueCount: 2,
			nodes: [
				{
					title: "Crash on Windows paths",
					url: "https://github.com/acme/parser/issues/12",
					createdAt: "2026-08-30T08:00:00Z",
					repository: { nameWithOwner: "acme/parser" },
				},
			],
		},
	};
}

/**
 * What stands at a README's path: a file's text, "folder" for a folder (GitHub answers {}),
 * or nothing.
 */
type Path = string | "folder";

/**
 * What GitHub finds for a repository: its README.md and readme.md; "gone" for a repository
 * deleted since (null); "other" for a node of another type ({}).
 */
type Found = { upper?: Path; lower?: Path } | "gone" | "other";

/** What stands at a path, as GitHub answers it. */
function file(path: Path | undefined) {
	if (path === undefined) return null;
	if (path === "folder") return {};
	return { text: path };
}

/**
 * The Readmes query's answer, following its variables ($ids: ["R_ledger", …]): each
 * repository's README.md and readme.md, as `found` gives them by name; no README for a name it
 * leaves out.
 */
function readmesData(found: Record<string, Found> = {}) {
	return (variables: GithubVariables) => ({
		nodes: z
			.array(z.string())
			.parse(variables.ids)
			.map((id) => {
				const readme = found[id.replace(nodeId(""), "")];
				if (readme === "gone") return null;
				if (readme === "other") return {};
				return { upper: file(readme?.upper), lower: file(readme?.lower) };
			}),
	});
}

/** Sara's GitHub as GitHub answers it, with these READMEs. */
function sara(found: Record<string, Found> = {}, repositories?: unknown[]) {
	return {
		Profile: profileData(repositories),
		OpenSource: openSourceData(),
		Readmes: readmesData(found),
	};
}

/** The local bucket the text Clef reads is kept in. */
const { dir, text } = localBucket("xhire");

beforeEach(() => {
	vi.stubEnv("GITHUB_TOKEN", "github-token");
	vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "account");
	vi.stubEnv("CLOUDFLARE_API_TOKEN", "cloudflare-token");
	vi.stubEnv("R2_BUCKET", "xhire");
	vi.stubEnv("R2_DIR", dir);
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
});

describe("readGithubProfile", () => {
	it("reads the calendar, the repositories and what they gave to others' repositories", async () => {
		mockGithub(sara({ ledger: { upper: "# Ledger\n\nBookkeeping." } }));

		expect(await readGithubProfile("sara")).toEqual({
			id: "U_sara",
			username: "Sara",
			calendar: [
				{ date: "2026-10-11", count: 0 },
				{ date: "2026-10-12", count: 4 },
				{ date: "2026-10-18", count: 1 },
			],
			repositories: [
				{
					name: "ledger",
					description: "Double-entry bookkeeping for small shops",
					url: "https://github.com/sara/ledger",
					homepage: "https://ledger.example.com",
					stars: 12,
					forks: 3,
					archived: false,
					template: false,
					languages: ["TypeScript", "CSS"],
					topics: ["accounting"],
					createdAt: Date.UTC(2025, 0, 10, 9),
					pushedAt: Date.UTC(2026, 9, 1, 18, 30),
					readme: "# Ledger\n\nBookkeeping.",
				},
			],
			openSource: {
				pullRequests: [
					{
						title: "Fix the parser on empty input",
						body: "Closes #12.",
						url: "https://github.com/acme/parser/pull/13",
						repository: "acme/parser",
						stars: 1500,
						state: "merged",
						createdAt: Date.UTC(2026, 8, 1, 10),
						additions: 20,
						deletions: 4,
						files: 2,
					},
				],
				pullRequestCount: 7,
				mergedCount: 5,
				issues: [
					{
						title: "Crash on Windows paths",
						url: "https://github.com/acme/parser/issues/12",
						repository: "acme/parser",
						createdAt: Date.UTC(2026, 7, 30, 8),
					},
				],
				issueCount: 2,
			},
		});
	});

	it("searches others' public repositories for the user's work, by the login GitHub spells", async () => {
		const requests = mockGithub(sara());

		await readGithubProfile("sara");

		expect(requests.find(({ query }) => query.includes("OpenSource"))?.variables).toEqual({
			pullRequests: "author:Sara -user:Sara is:public type:pr sort:created-desc",
			merged: "author:Sara -user:Sara is:public type:pr is:merged",
			issues: "author:Sara -user:Sara is:public type:issue sort:created-desc",
		});
	});

	it("leaves out an empty repository, and reads an unset description or homepage as null", async () => {
		mockGithub(
			sara({}, [
				repositoryData({ name: "empty", isEmpty: true }),
				repositoryData({ name: "never-pushed", pushedAt: null }),
				repositoryData({ name: "bare", description: null, homepageUrl: "" }),
			]),
		);

		const profile = await readGithubProfile("sara");

		expect(profile?.repositories).toEqual([
			expect.objectContaining({ name: "bare", description: null, homepage: null }),
		]);
	});

	it("reads README.md, or readme.md without one, cut at README_OPENING_CHARACTERS", async () => {
		const names = ["upper", "lower", "both", "blank", "folder", "none", "gone", "other", "long"];
		mockGithub(
			sara(
				{
					upper: { upper: "# Upper" },
					lower: { lower: "# Lower" },
					both: { upper: "# README.md", lower: "# readme.md" },
					blank: { upper: " \n", lower: "# Lower after a blank README.md" },
					folder: { upper: "folder", lower: "# Lower beside a README.md folder" },
					gone: "gone",
					other: "other",
					long: { upper: "x".repeat(README_OPENING_CHARACTERS + 1) },
				},
				names.map((name) => repositoryData({ name })),
			),
		);

		const profile = await readGithubProfile("sara");

		expect(profile?.repositories.map(({ name, readme }) => [name, readme])).toEqual([
			["upper", "# Upper"],
			["lower", "# Lower"],
			["both", "# README.md"],
			["blank", "# Lower after a blank README.md"],
			["folder", "# Lower beside a README.md folder"],
			["none", null],
			["gone", null],
			["other", null],
			["long", `${"x".repeat(README_OPENING_CHARACTERS - 1)}…`],
		]);
	});

	it("reads a list or item GitHub answers null as none, and unmeasured languages as none", async () => {
		mockGithub({
			...sara({}, [repositoryData({ languages: null, repositoryTopics: { nodes: null } }), null]),
			OpenSource: {
				pullRequests: { issueCount: 3, nodes: [null, {}, pullRequestData()] },
				merged: { issueCount: 1 },
				issues: { issueCount: 0, nodes: null },
			},
		});

		const profile = await readGithubProfile("sara");

		expect(profile?.repositories).toEqual([
			expect.objectContaining({ name: "ledger", languages: [], topics: [] }),
		]);
		expect(profile?.openSource.pullRequests).toHaveLength(1);
		expect(profile?.openSource.issues).toEqual([]);
	});

	it("reads the READMEs README_BATCH repositories a query, keeping the profile's order", async () => {
		const names = Array.from({ length: README_BATCH + 1 }, (_, index) => `repo-${index}`);
		const requests = mockGithub(
			sara(
				Object.fromEntries(names.map((name) => [name, { upper: `# ${name}` }])),
				names.map((name) => repositoryData({ name })),
			),
		);

		const profile = await readGithubProfile("sara");

		const batches = requests
			.filter(({ query }) => query.includes("Readmes"))
			.map(({ variables }) => z.array(z.string()).parse(variables.ids));
		expect(batches.map((ids) => ids.length)).toEqual([README_BATCH, 1]);
		expect(batches.at(0)?.at(0)).toBe(nodeId("repo-0"));
		expect(profile?.repositories.map(({ readme }) => readme)).toEqual(
			names.map((name) => `# ${name}`),
		);
	});

	it("reads a pull request with no description as null", async () => {
		mockGithub({
			...sara(),
			OpenSource: openSourceData([pullRequestData({ body: " \n", state: "OPEN" })]),
		});

		const profile = await readGithubProfile("sara");

		expect(profile?.openSource.pullRequests).toEqual([
			expect.objectContaining({ body: null, state: "open" }),
		]);
	});

	it("returns null for a username that names no user, without reading more", async () => {
		const requests = mockGithub({ Profile: { user: null } });

		expect(await readGithubProfile("github")).toBeNull();
		expect(requests).toHaveLength(1);
	});

	it("gives up at once on data in a shape we do not read", async () => {
		mockGithub({ Profile: { user: { login: "Sara" } } });

		const error = await readGithubProfile("sara").catch((e) => e);

		expect(error).toBeInstanceOf(ApplicationFailure);
		expect(error).toMatchObject({ nonRetryable: true, type: "GithubPayloadChanged" });
	});
});

describe("pickGithubRepositories", () => {
	it("asks Clef about each repository against the job, and keeps what it read", async () => {
		const requests = mockClef({ "pick-2": { skip: 0.2, relevant: 0.8 } });
		const repositories = [repository({ name: "dotfiles" }), repository({ name: "ledger" })];

		const { answers, prompt } = await pickGithubRepositories({
			brief,
			repositories,
			prompt: "prompts/0b6f/github/pick.txt",
		});

		expect(answers).toEqual({ "pick-1": { skip: 1 }, "pick-2": { skip: 0.2, relevant: 0.8 } });
		expect(prompt).toBe("prompts/0b6f/github/pick.txt");
		const read = text("prompts/0b6f/github/pick.txt");
		const request = requests.at(0);
		if (request === undefined) throw new Error("Clef was not asked");
		expect(request.state).toBe(read);
		expect(read).toContain("## Repository 2: ledger");
		expect(Object.keys(request.questions)).toEqual(["pick-1", "pick-2"]);
		expect(request.questions["pick-1"]?.criteria).toEqual(PICK);
	});

	it("asks nothing of Clef with no repository", async () => {
		const requests = mockClef();

		expect(
			await pickGithubRepositories({
				brief,
				repositories: [],
				prompt: "prompts/0b6f/github/none.txt",
			}),
		).toEqual({ answers: {}, prompt: null, request: null });
		expect(requests).toHaveLength(0);
		expect(text("prompts/0b6f/github/none.txt")).toBeNull();
	});
});

describe("judgeGithubRepository", () => {
	it("asks Clef how the repository is built, over its text, and keeps what it read", async () => {
		const requests = mockClef({ complexity: { application: 0.7, library: 0.3 } });

		const { answers, prompt } = await judgeGithubRepository({
			repository: repository(),
			code: code(),
			prompt: "prompts/0b6f/github/repositories/ledger.txt",
		});

		expect(answers).toMatchObject({ complexity: { application: 0.7, library: 0.3 } });
		expect(prompt).toBe("prompts/0b6f/github/repositories/ledger.txt");
		const read = text("prompts/0b6f/github/repositories/ledger.txt");
		const request = requests.at(0);
		if (request === undefined) throw new Error("Clef was not asked");
		expect(request.state).toBe(read);
		expect(read).toContain("# Repository: ledger");
		expect(Object.keys(request.questions)).toEqual([
			"complexity",
			"commits",
			"docs",
			"structure",
			"testing",
			"error-handling",
			"security",
		]);
	});
});

describe("judgeGithubPullRequests", () => {
	it("asks Clef the kind of each pull request, over their text, and keeps what it read", async () => {
		const requests = mockClef({ "kind-1": { fix: 0.9, feature: 0.1 } });

		const prompt = "prompts/0b6f/github/pull-requests.txt";
		const judged = await judgeGithubPullRequests({ pullRequests: [pullRequest()], prompt });

		const read = text(prompt);
		if (read === null) throw new Error("the text Clef read should be kept");
		expect(judged).toEqual({
			answers: { "kind-1": { fix: 0.9, feature: 0.1 } },
			prompt,
			request: expect.objectContaining({ model: "clef", prompt, inputTokens: tokens(read) }),
		});
		expect(requests.at(0)?.state).toBe(read);
		expect(read).toContain("## Pull request 1: Fix the parser on empty input");
	});

	it("asks nothing of Clef with no pull request", async () => {
		const requests = mockClef();

		expect(
			await judgeGithubPullRequests({ pullRequests: [], prompt: "prompts/0b6f/github/none.txt" }),
		).toEqual({ answers: {}, prompt: null, request: null });
		expect(requests).toHaveLength(0);
	});
});
