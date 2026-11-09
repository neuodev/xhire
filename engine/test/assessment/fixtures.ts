import { commit, treeSummary } from "@test/github/fixtures";

import type { Issue, PullRequest, Submission } from "@/assessment/submission";

/** Builders for the assessment tests: a submission and its history, each overridable. */

/** An open issue, opened on 30 August 2026, with a description. */
export function issue(overrides: Partial<Issue> = {}): Issue {
	return {
		number: 1,
		title: "Limit per key",
		body: "Each API key gets its own bucket.",
		state: "open",
		createdAt: Date.UTC(2026, 7, 30),
		...overrides,
	};
}

/** A merged pull request, opened on 1 September 2026, with a description. */
export function pullRequest(overrides: Partial<PullRequest> = {}): PullRequest {
	return {
		...issue({ number: 2, title: "Add a sliding window", body: "Refills per second." }),
		state: "closed",
		createdAt: Date.UTC(2026, 8, 1),
		merged: true,
		...overrides,
	};
}

/**
 * Galal's rate limiter, read: an assessment of two checks, a README and a source file, two
 * commits, a pull request and an issue.
 */
export function submission(overrides: Partial<Submission> = {}): Submission {
	return {
		instructions: "## Context\n\nLimit each client to 10 requests a second.",
		rubric: ["Returns 429 once a client goes over its limit.", "Refills at 1 token a second."],
		paths: ["README.md", "src/limiter.ts"],
		summary: treeSummary({ files: 2, testFiles: 0 }),
		files: {
			read: [
				{ path: "README.md", text: "# Rate limiter", bytes: 14 },
				{ path: "src/limiter.ts", text: "export const limit = 10;", bytes: 24 },
			],
			unread: 0,
		},
		commits: {
			latest: [commit("feat: refill per second"), commit("feat: limit requests")],
			total: 2,
		},
		pullRequests: { latest: [pullRequest()], total: 1, mergedCount: 1 },
		issues: { latest: [issue()], total: 1, closedCount: 0 },
		...overrides,
	};
}
