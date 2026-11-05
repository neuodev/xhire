import { code, pullRequest, repository, treeSummary } from "@test/github/fixtures";
import { brief } from "@test/linkedin/fixtures";
import { describe, expect, it } from "vitest";

import { PULL_REQUEST_BODY_CHARACTERS } from "@/github/criteria";
import { pickState, pullRequestsState, repositoryState } from "@/github/state";

describe("pickState", () => {
	it("reads the job, then every repository, numbered, with the opening of its README", () => {
		const text = pickState({
			brief,
			repositories: [
				repository({ name: "dotfiles", readme: null, description: null, topics: [] }),
				repository({ homepage: "https://ledger.example.com" }),
			],
		});

		const job = text.indexOf("# Job");
		const repositories = text.indexOf("# Candidate's GitHub repositories");
		expect(job).toBeGreaterThanOrEqual(0);
		expect(repositories).toBeGreaterThan(job);
		expect(text).toContain(`Role: ${brief.role}`);
		expect(text).toContain(
			[
				"## Repository 1: dotfiles",
				"",
				"Description: (none)",
				"Languages: TypeScript, CSS",
				"Topics: (none)",
				"Homepage: (none)",
				"Stars: 12, forks: 3",
				"Created 2025-01-10, last pushed 2026-10-01",
				"Archived: no",
				"Template: no",
				"",
				"README, its opening:",
				"(none)",
			].join("\n"),
		);
		expect(text).toContain("## Repository 2: ledger");
		expect(text).toContain("Homepage: https://ledger.example.com");
		expect(text.endsWith("# Ledger\n\nBookkeeping for small shops, with a REST API.")).toBe(true);
	});

	it("says when a repository is archived or a template", () => {
		const text = pickState({
			brief,
			repositories: [repository({ archived: true, template: true })],
		});

		expect(text).toContain(
			"Archived: yes, read-only and no longer worked on\nTemplate: yes, others generate repositories from it",
		);
	});

	it("says when there is no repository", () => {
		expect(pickState({ brief, repositories: [] })).toContain(
			"forks left out, the latest pushed first.\n\n(none)",
		);
	});
});

describe("repositoryState", () => {
	it("reads the repository's details, tree, README, manifests, commits and code, in order", () => {
		const text = repositoryState({ repository: repository(), code: code() });

		const order = [
			"# Repository: ledger",
			"# Tree",
			"# README",
			"# Manifests",
			"# Their commits",
			"# Source files",
			"# Test files",
		].map((heading) => text.indexOf(heading));
		expect(order.every((at) => at >= 0)).toBe(true);
		expect(order).toEqual(order.toSorted((a, b) => a - b));
		expect(text).not.toContain("# Job");
		expect(text).toContain("Description: Double-entry bookkeeping for small shops");
		expect(text).toContain(
			[
				"4 files of their own, dependencies and build output left out: 1 source, 1 test, 0 docs.",
				"CI: (none)",
				"Files that look like committed secrets (their contents not read): (none)",
				"Dependencies kept up to date by Dependabot or Renovate: no",
				"Security policy (SECURITY.md): no",
			].join("\n"),
		);
		expect(text).toContain("# README\n\n# Ledger\n\nBookkeeping.");
		expect(text).toContain('## package.json\n\n```\n{ "name": "ledger" }\n```');
		expect(text).toContain("12 commits of theirs on its default branch in the 2 years");
		expect(text).toContain(
			"- 2026-09-01, +20 −4 in 2 files: feat: accept refunds\n  Cards and wallets.\n- 2026-09-01, +20 −4 in ? files: fix: round down",
		);
		expect(text).toContain("## src/refunds.ts\n\n```\nexport function refund() {}\n```");
		expect(text.endsWith("## test/refunds.test.ts\n\n```\ntest('refund')\n```")).toBe(true);
	});

	it("says what is missing, and when GitHub cut the tree", () => {
		const text = repositoryState({
			repository: repository(),
			code: code({
				summary: treeSummary({
					files: 0,
					sourceFiles: 0,
					testFiles: 0,
					truncated: true,
					secrets: [".env", "certs/server.pem"],
					dependencyUpdates: true,
					securityPolicy: true,
				}),
				readme: null,
				manifests: [],
				commits: [],
				commitCount: 0,
				sources: [],
				tests: [],
			}),
		});

		expect(text).toContain("left out (at least: GitHub cut the tree): 0 source");
		expect(text).toContain(
			"(their contents not read): .env, certs/server.pem\nDependencies kept up to date by Dependabot or Renovate: yes\nSecurity policy (SECURITY.md): yes",
		);
		expect(text).toContain("# README\n\n(none)");
		expect(text).toContain("# Manifests\n\n(none)");
		expect(text).toContain(
			"newest first, each with the lines it added and removed and the files it changed:\n\n(none)",
		);
		expect(text.endsWith("each cut at 8000 characters:\n\n(none)")).toBe(true);
	});
});

describe("pullRequestsState", () => {
	it("reads each pull request, numbered, with its description cut", () => {
		const text = pullRequestsState({
			pullRequests: [
				pullRequest(),
				pullRequest({
					title: "Add a guide",
					state: "open",
					body: "x".repeat(PULL_REQUEST_BODY_CHARACTERS + 1),
				}),
				pullRequest({ title: "Bump zod", body: null, state: "closed" }),
			],
		});

		expect(text.startsWith("# Their pull requests\n\nThe candidate's latest pull requests")).toBe(
			true,
		);
		expect(text).toContain(
			[
				"## Pull request 1: Fix the parser on empty input",
				"",
				"Repository: acme/parser, 1500 stars",
				"State: merged, opened 2026-09-01",
				"Changed: +20 −4 in 2 files",
				"",
				"Closes #12.",
			].join("\n"),
		);
		expect(text).toContain(`## Pull request 2: Add a guide`);
		expect(text).toContain(`${"x".repeat(PULL_REQUEST_BODY_CHARACTERS - 1)}…`);
		expect(
			text.endsWith(
				"State: closed, opened 2026-09-01\nChanged: +20 −4 in 2 files\n\n(no description)",
			),
		).toBe(true);
	});

	it("says when there is none", () => {
		expect(pullRequestsState({ pullRequests: [] }).endsWith("characters.\n\n(none)")).toBe(true);
	});
});
