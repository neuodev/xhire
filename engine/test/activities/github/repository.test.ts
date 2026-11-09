import { mockGithub } from "@test/github";
import { treeSummary } from "@test/github/fixtures";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { readGithubRepository } from "@/activities/github/repository";
import { COMMIT_BODY_CHARACTERS, SOURCE_CHARACTERS } from "@/github/criteria";

/** Where the REST API answers ledger's tree. */
const TREE = "/repos/sara/ledger/git/trees/HEAD";

/** The repository read in every test: Sara's ledger, last pushed on 1 October 2026. */
const LEDGER = { owner: "sara", name: "ledger", author: "U_sara", pushedAt: Date.UTC(2026, 9, 1) };

/** The REST API's tree, of these files with their sizes; a folder among them, as GitHub lists. */
function treeData(files: Record<string, number>, truncated = false) {
	return {
		sha: "abc",
		url: "https://api.github.com/repos/sara/ledger/git/trees/abc",
		truncated,
		tree: [
			{ path: "src", mode: "040000", type: "tree", sha: "d1", url: "https://api.github.com/t" },
			...Object.entries(files).map(([path, size]) => ({
				path,
				mode: "100644",
				type: "blob",
				sha: "f1",
				size,
				url: "https://api.github.com/b",
			})),
		],
	};
}

/** A commit as the COMMITS query answers it. */
function commitData(message: string) {
	return {
		message,
		committedDate: "2026-09-01T10:00:00Z",
		additions: 20,
		deletions: 4,
		changedFilesIfAvailable: 2,
	};
}

/** The COMMITS query's answer: these commits, of `count`. */
function commitsData(messages: string[], count = messages.length) {
	return {
		repository: {
			defaultBranchRef: {
				target: { history: { totalCount: count, nodes: messages.map(commitData) } },
			},
		},
	};
}

/** The files ledger's tree holds: a README, a manifest, two folders of code, and a test. */
const FILES = {
	"README.md": 300,
	"package.json": 400,
	"src/index.ts": 2_000,
	"src/api/refunds.ts": 9_000,
	"src/api/refunds.test.ts": 3_000,
	"pnpm-lock.yaml": 90_000,
};

beforeEach(() => {
	vi.stubEnv("GITHUB_TOKEN", "github-token");
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
});

describe("readGithubRepository", () => {
	it("reads the tree, their commits, and the files the tree says to read", async () => {
		const requests = mockGithub(
			{
				Commits: commitsData(["feat: accept refunds\n\nCards and wallets.", "fix: round down"], 12),
				Files: {
					repository: {
						f0: { text: "# Ledger" },
						f1: { text: '{ "name": "ledger" }' },
						f2: { text: "x".repeat(SOURCE_CHARACTERS + 1) },
						f3: { text: "export {};" },
						f4: { text: "test('refunds')" },
					},
				},
			},
			{ [TREE]: treeData(FILES) },
		);

		const code = await readGithubRepository(LEDGER);

		expect(code).toEqual({
			name: "ledger",
			paths: [
				"README.md",
				"package.json",
				"src/index.ts",
				"src/api/refunds.test.ts",
				"src/api/refunds.ts",
			],
			summary: treeSummary({ files: 5, sourceFiles: 2 }),
			readme: { path: "README.md", text: "# Ledger", bytes: 300 },
			manifests: [{ path: "package.json", text: '{ "name": "ledger" }', bytes: 400 }],
			sources: [
				{
					path: "src/api/refunds.ts",
					text: `${"x".repeat(SOURCE_CHARACTERS - 1)}…`,
					bytes: 9_000,
				},
				{ path: "src/index.ts", text: "export {};", bytes: 2_000 },
			],
			tests: [{ path: "src/api/refunds.test.ts", text: "test('refunds')", bytes: 3_000 }],
			commits: [
				{
					headline: "feat: accept refunds",
					body: "Cards and wallets.",
					committedAt: Date.UTC(2026, 8, 1, 10),
					additions: 20,
					deletions: 4,
					changedFileCount: 2,
				},
				expect.objectContaining({ headline: "fix: round down", body: null }),
			],
			commitCount: 12,
		});
		const [commits, files] = requests;
		expect(commits?.variables).toEqual({
			owner: "sara",
			name: "ledger",
			author: "U_sara",
			since: "2024-10-01T00:00:00.000Z",
		});
		expect(files?.query).toContain('f2: object(expression: "HEAD:src/api/refunds.ts")');
	});

	it("cuts a commit's body at COMMIT_BODY_CHARACTERS", async () => {
		mockGithub(
			{
				Commits: commitsData([`feat: a\n\n${"y".repeat(COMMIT_BODY_CHARACTERS + 1)}`]),
				Files: { repository: {} },
			},
			{ [TREE]: treeData({ "README.md": 10 }) },
		);

		const code = await readGithubRepository(LEDGER);

		expect(code?.commits.at(0)?.body).toBe(`${"y".repeat(COMMIT_BODY_CHARACTERS - 1)}…`);
	});

	it("reads no files when the tree has none to read, and no commits on an empty branch", async () => {
		const requests = mockGithub(
			{ Commits: { repository: { defaultBranchRef: null } } },
			{ [TREE]: treeData({ "logo.png": 5_000 }) },
		);

		const code = await readGithubRepository(LEDGER);

		expect(code).toMatchObject({ readme: null, sources: [], commits: [], commitCount: 0 });
		expect(requests.map(({ query }) => query.split("(")[0])).toEqual(["query Commits"]);
	});

	it("returns null for a repository gone, or emptied, since it was listed", async () => {
		const gone = { Commits: { repository: null } };

		mockGithub(gone, { [TREE]: Response.json({ message: "Not Found" }, { status: 404 }) });
		expect(await readGithubRepository(LEDGER)).toBeNull();

		vi.restoreAllMocks();
		mockGithub(gone, {
			[TREE]: Response.json({ message: "Git Repository is empty." }, { status: 409 }),
		});
		expect(await readGithubRepository(LEDGER)).toBeNull();
	});
});
