import { ApplicationFailure } from "@temporalio/activity";
import { mockGithub } from "@test/github";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { readGithubProfile } from "@/activities/github";

/** A repository as GitHub's PROFILE query answers it, overridable. */
function repositoryData(overrides: object = {}) {
	return {
		name: "ledger",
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
function profileData(repositories: object[] = [repositoryData()]) {
	return {
		user: {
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

beforeEach(() => {
	vi.stubEnv("GITHUB_TOKEN", "github-token");
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
});

describe("readGithubProfile", () => {
	it("reads the calendar, the repositories and what they gave to others' repositories", async () => {
		mockGithub({ Profile: profileData(), OpenSource: openSourceData() });

		expect(await readGithubProfile("sara")).toEqual({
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
		const requests = mockGithub({ Profile: profileData(), OpenSource: openSourceData() });

		await readGithubProfile("sara");

		expect(requests.map(({ variables }) => variables)).toEqual([
			{ login: "sara" },
			{
				pullRequests: "author:Sara -user:Sara is:public type:pr sort:created-desc",
				merged: "author:Sara -user:Sara is:public type:pr is:merged",
				issues: "author:Sara -user:Sara is:public type:issue sort:created-desc",
			},
		]);
	});

	it("leaves out an empty repository, and reads an unset description or homepage as null", async () => {
		mockGithub({
			Profile: profileData([
				repositoryData({ name: "empty", isEmpty: true }),
				repositoryData({ name: "never-pushed", pushedAt: null }),
				repositoryData({ name: "bare", description: null, homepageUrl: "" }),
			]),
			OpenSource: openSourceData(),
		});

		const profile = await readGithubProfile("sara");

		expect(profile?.repositories).toEqual([
			expect.objectContaining({ name: "bare", description: null, homepage: null }),
		]);
	});

	it("reads a pull request with no description as null", async () => {
		mockGithub({
			Profile: profileData(),
			OpenSource: openSourceData([pullRequestData({ body: " \n", state: "OPEN" })]),
		});

		const profile = await readGithubProfile("sara");

		expect(profile?.openSource.pullRequests).toEqual([
			expect.objectContaining({ body: null, state: "open" }),
		]);
	});

	it("returns null for a username that names no user, without searching", async () => {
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
