import type { CvReport, GithubReport, LinkedinReport } from "@xhire/db/schemas";

import type { Plan, PlanQuestion } from "@/interview/screening/plan";

/** What screening Galal's CV found. */
export const cvReport: CvReport = {
	skipped: null,
	answers: { seniority: { senior: 0.8, mid: 0.2 } },
	prompt: "applications/0b6f/analysis/prompts/cv/prompt.txt",
};

/**
 * What screening his LinkedIn found: a gap, how his timeline matches his CV, and two
 * recommendations, the second unnamed and without a quality answer.
 */
export const linkedinReport: LinkedinReport = {
	skipped: null,
	flags: [{ flag: "gap", details: { from: "2020-06", to: "2021-04", months: 10 } }],
	recommendations: [
		{
			writer: "Hesham Adel",
			headline: "Engineering Manager at Paymob",
			text: "I managed Galal for two years; he rebuilt our payouts service.",
			relationship: { "managed-directly": 0.8, teammate: 0.2 },
			quality: { relevant: 0.7, generic: 0.3 },
		},
		{
			writer: null,
			headline: null,
			text: "Great to work with.",
			relationship: { teammate: 0.9, other: 0.1 },
			quality: null,
		},
	],
	answers: { "timeline-match": { consistent: 0.3, conflicting: 0.7 } },
	prompt: "applications/0b6f/analysis/prompts/linkedin/prompt.txt",
};

/** What screening his GitHub found: weekly work on one repository, a pull request merged. */
export const githubReport: GithubReport = {
	skipped: null,
	activity: {
		year: { level: "weekly", activeDays: 120, contributions: 480 },
		halfYear: { level: "weekly", activeDays: 70, contributions: 260 },
	},
	pick: {
		repositories: ["ledger"],
		answers: {},
		prompt: "applications/0b6f/analysis/prompts/github/pick/prompt.txt",
	},
	repositories: [
		{
			name: "ledger",
			url: "https://github.com/galal/ledger",
			summary: {
				files: 140,
				sourceFiles: 90,
				testFiles: 30,
				docsFiles: 4,
				ci: ["GitHub Actions"],
				secrets: [],
				dependencyUpdates: true,
				securityPolicy: false,
				truncated: false,
			},
			conventional: { level: "most", commits: 200, conventional: 170 },
			commits: 200,
			answers: { tests: { thorough: 0.6, some: 0.4 } },
			prompt: "applications/0b6f/analysis/prompts/github/repositories/ledger/prompt.txt",
		},
	],
	openSource: {
		level: "occasional",
		pullRequestCount: 3,
		mergedCount: 1,
		issueCount: 2,
		pullRequests: [
			{
				title: "Fix rounding in currency conversion",
				url: "https://github.com/shopspring/decimal/pull/1",
				repository: "shopspring/decimal",
				stars: 6_000,
				state: "merged",
				createdAt: 0,
				additions: 12,
				deletions: 3,
				files: 2,
			},
		],
		issues: [],
		answers: {},
		prompt: "applications/0b6f/analysis/prompts/github/pull-requests/prompt.txt",
	},
};

/**
 * A plan Sonnet could write for Galal, a backend engineer applying to a senior payments role: one
 * that keeps every rule. Its must questions take 3 + 2 + 1 = 6 minutes, the most allowed besides
 * our fixed sections' 7; its second technical question is if-time.
 */

/** A question on `topic`, of these minutes and priority. */
export function question(
	topic: string,
	minutes: number,
	priority: PlanQuestion["priority"] = "must",
): PlanQuestion {
	return {
		groundedIn: `His ${topic} at Paymob.`,
		question: `How did you approach ${topic} at Paymob?`,
		followUps: ["Why that way?", "What would you change?"],
		listenFor: ["Concrete numbers and his own part in it."],
		minutes,
		priority,
	};
}

/** The plan, every rule kept; `overrides` replaces its top-level fields. */
export function plan(overrides: Partial<Plan> = {}): Plan {
	return {
		jobInMyOwnWords: "A senior backend engineer to build a payments platform.",
		candidateInMyOwnWords: "Galal has built payment services at Paymob for three years.",
		roles: [
			{
				title: "Backend Engineer",
				company: "Paymob",
				period: "Apr 2021 to now",
				responsibilities: "The ledger and refunds services.",
				achievements: "Cut refund time from days to minutes.",
				source: "both",
				worthAsking: true,
			},
		],
		projects: [
			{
				name: "ledger",
				source: "github",
				whatTheyBuilt: "A double-entry ledger in Go.",
				angle: "How it stays consistent under concurrent writes.",
			},
		],
		claimsToCheck: [
			{
				claim: "He led a team of eight.",
				evidence: "The CV says he led eight; LinkedIn lists him as an individual contributor.",
				concern: "conflict",
				section: "resume-walkthrough",
				question: "Who did you work with on the refunds service, and what was your part?",
			},
		],
		mustMinutes: "resume-walkthrough 3, technical-skills 2, ai-in-daily-work 1",
		sections: {
			"resume-walkthrough": { questions: [question("refunds", 3)] },
			"technical-skills": {
				questions: [question("ledger", 2), question("currency rounding", 3, "if-time")],
			},
			"ai-in-daily-work": { questions: [question("tooling", 1)] },
		},
		checks: {
			open: { rationale: "Each asks how or why.", isSatisfied: true },
			discreet: { rationale: "No question names the analysis.", isSatisfied: true },
			grounded: { rationale: "Each names Paymob or the ledger.", isSatisfied: true },
			fair: { rationale: "The team claim is asked as curiosity.", isSatisfied: true },
			lawful: { rationale: "Only the work is asked about.", isSatisfied: true },
			leavesOurs: { rationale: "None asks about feedback or past situations.", isSatisfied: true },
		},
		...overrides,
	};
}
