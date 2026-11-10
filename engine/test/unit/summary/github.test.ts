import { describe, expect, it } from "vitest";

import { type GithubSummarySources, renderGithubSummaryMessage } from "@/summary/github";

/** What the GitHub's summary reads: weekly work, one repository read closely, one pull request. */
const SOURCES: GithubSummarySources = {
	pickPrompt: "# Job\n\nSenior Backend Engineer",
	pullRequestsPrompt: "# Their pull requests\n\n## Pull request 1: Fix rounding",
	activity: {
		year: { level: "weekly", activeDays: 120, contributions: 480 },
		halfYear: { level: "monthly", activeDays: 20, contributions: 60 },
	},
	openSource: { level: "occasional", mergedCount: 1, pullRequestCount: 3, issueCount: 2 },
	pullRequestQuestions: {
		"kind-1": {
			type: "choice",
			instructions: "Pull request 1: what kind of change does it make?",
			criteria: { fix: "A fix.", feature: "A feature." },
		},
	},
	pullRequestAnswers: { "kind-1": { fix: 0.9, feature: 0.1 } },
	repositories: [
		{
			name: "ledger",
			commits: 200,
			conventional: "most",
			clefQuestions: {
				tests: {
					type: "choice",
					instructions: "How well is the repository tested?",
					criteria: { some: "Some tests.", thorough: "Thorough tests." },
				},
			},
			clefAnswers: { tests: { thorough: 0.6, some: 0.4 } },
		},
	],
};

describe("renderGithubSummaryMessage", () => {
	it("puts both prompts Clef read between tags, then what our code counted", () => {
		const message = renderGithubSummaryMessage(SOURCES);

		expect(message).toContain(
			"<sources>\n# Job\n\nSenior Backend Engineer\n\n# Their pull requests\n\n## Pull request 1: Fix rounding\n</sources>",
		);
		expect(message).toContain(
			[
				"# What the analysis measured of the GitHub",
				"",
				"- Contributions over the last year: weekly, 480 on 120 days.",
				"- Contributions over the last six months: monthly, 60 on 20 days.",
				"- Open source: occasional, 1 of 3 pull requests merged, 2 issues opened.",
			].join("\n"),
		);
	});

	it("lists what Clef found of each repository under its name, then of the pull requests", () => {
		const message = renderGithubSummaryMessage(SOURCES);

		expect(message).toContain(
			"## Repository ledger\n\n- 200 of their commits, conventional commits: most.\n- How well is the repository tested?\n  Answer: thorough, 60% likely. Thorough tests.",
		);
		expect(message).toContain(
			"# What the analysis found about their pull requests\n\n- Pull request 1: what kind of change does it make?\n  Answer: fix, 90% likely. A fix.",
		);
	});

	it("says what is missing: no pull requests, no calendar, no repository read closely", () => {
		const message = renderGithubSummaryMessage({
			...SOURCES,
			pullRequestsPrompt: null,
			pullRequestQuestions: null,
			pullRequestAnswers: {},
			activity: null,
			repositories: [],
		});

		expect(message).toContain("(no pull requests to others' repositories)\n</sources>");
		expect(message).toContain("- Contributions: no calendar to count.");
		expect(message).toContain(
			"# What the analysis found about each repository it read closely\n\n(none)",
		);
		expect(message).toContain("# What the analysis found about their pull requests\n\n(nothing)");
	});
});
