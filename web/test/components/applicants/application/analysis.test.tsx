import { renderInEnglish } from "@test/intl";
import { newApplicationId } from "@xhire/common";
import type { CvReport, GithubReport, LinkedinReport } from "@xhire/db/schemas";
import { describe, expect, it, vi } from "vitest";

import { type Findings, readFindings } from "@/applications/analysis";
import type { AnalysisView } from "@/components/applicants/application/address";
import {
	ApplicationAnalysis,
	ApplicationAnalysisSkeleton,
} from "@/components/applicants/application/analysis";

/** Base UI draws a closed fold's panel and a tooltip only in a browser: here, they always show. */
vi.mock("@base-ui/react/collapsible", () => {
	const Part = ({ children }: { children: unknown }) => children;
	return { Collapsible: { Root: Part, Trigger: Part, Panel: Part } };
});
vi.mock("@base-ui/react/tooltip", () => {
	const Part = ({ children }: { children: unknown }) => children;
	const Trigger = ({ render }: { render: unknown }) => render;
	return { Tooltip: { Root: Part, Trigger, Portal: Part, Positioner: Part, Popup: Part } };
});

/** What every analysis records. */
const BASE = { applicationId: newApplicationId(), version: 1, createdAt: Date.UTC(2026, 9, 20) };

/** A CV read. */
const CV: CvReport = {
	skipped: null,
	answers: { seniority: { senior: 0.64, mid: 0.36 } },
	prompt: null,
};

/** A LinkedIn read, with a flag and two recommendations. */
const LINKEDIN: LinkedinReport = {
	skipped: null,
	flags: [{ flag: "no-photo", details: {} }],
	recommendations: [
		{
			writer: "Omar Nabil",
			headline: "Engineering Manager",
			text: "Led the rewrite.",
			relationship: { "managed-directly": 0.9, teammate: 0.1 },
			quality: { specific: 0.7, generic: 0.3 },
		},
		{ writer: null, headline: null, text: "Great.", relationship: null, quality: null },
	],
	answers: { photo: { casual: 1 } },
	prompt: null,
};

/** A tree with a committed secret. */
const TREE = {
	files: 86,
	sourceFiles: 31,
	testFiles: 12,
	docsFiles: 3,
	ci: [],
	secrets: ["config/prod.env"],
	dependencyUpdates: false,
	securityPolicy: false,
	truncated: false,
};

/** A GitHub read, with a repository and a pull request, the last without a kind. */
const GITHUB: GithubReport = {
	skipped: null,
	activity: {
		year: { level: "weekly", activeDays: 160, contributions: 1240 },
		halfYear: { level: "daily", activeDays: 150, contributions: 700 },
	},
	pick: null,
	repositories: [
		{
			name: "queue-kit",
			url: "https://github.com/galal/queue-kit",
			summary: TREE,
			conventional: { level: "most", commits: 48, conventional: 30 },
			commits: 412,
			answers: { complexity: { library: 0.8, utility: 0.2 } },
			prompt: null,
		},
	],
	openSource: {
		level: "occasional",
		pullRequestCount: 2,
		mergedCount: 1,
		issueCount: 0,
		pullRequests: [
			{
				title: "Add a retry limit",
				url: "https://github.com/omar/retry/pull/1",
				repository: "omar/retry",
				stars: 10,
				state: "merged",
				createdAt: Date.UTC(2026, 2, 10),
				additions: 48,
				deletions: 6,
				files: 3,
			},
			{
				title: "Fix a typo",
				url: "https://github.com/omar/retry/pull/2",
				repository: "omar/retry",
				stars: 10,
				state: "open",
				createdAt: Date.UTC(2026, 2, 11),
				additions: 1,
				deletions: 1,
				files: 1,
			},
		],
		issues: [],
		answers: { "kind-1": { fix: 1 } },
		prompt: null,
	},
};

/** Findings with every source read, with `changes` on top. */
function findings(changes: Partial<Findings> = {}): Findings {
	return {
		...readFindings({
			analyses: [
				{ ...BASE, source: "cv", report: CV },
				{ ...BASE, source: "linkedin", report: LINKEDIN },
				{ ...BASE, source: "github", report: GITHUB },
			],
			score: null,
			summaries: [{ subject: "cv", textByLocale: { en: "Backend engineer at two companies." } }],
			locale: "en",
		}),
		...changes,
	};
}

/** Nothing read of any source. */
const UNREAD = readFindings({ analyses: [], score: null, summaries: [], locale: "en" });

/** A view, as markup. */
function render(
	view: AnalysisView,
	value: Findings,
	options: { reading?: boolean; asks?: "senior" | null; handle?: string | null } = {},
): string {
	const handle = options.handle === undefined ? "galal" : options.handle;
	return renderInEnglish(
		<ApplicationAnalysis
			view={view}
			findings={value}
			reading={options.reading === true}
			links={{ github: handle, linkedin: handle }}
			cv={{ src: "/cv", name: "cv.pdf" }}
			asks={options.asks === undefined ? "senior" : options.asks}
		/>,
	);
}

describe("ApplicationAnalysis", () => {
	it("shows the CV's summary, likeliest answers and rail", () => {
		const html = render("cv", findings());
		expect(html).toContain("Backend engineer at two companies.");
		expect(html).toContain("Seniority");
		expect(html).toContain(">Senior<");
		expect(html).toContain("Job level");
		expect(html).toContain("Oct 20, 2026");
		expect(html).toContain("cv.pdf");
	});

	it("leaves out what the job does not ask", () => {
		expect(render("cv", findings(), { asks: null })).not.toContain("Job level");
	});

	it("shows LinkedIn's answers, flags and recommendations", () => {
		const html = render("linkedin", findings());
		expect(html).toContain("Casual");
		expect(html).toContain("No photo");
		expect(html).toContain("Omar Nabil");
		expect(html).toContain("Direct manager");
		expect(html).toContain("Specific");
		expect(html).toContain("Unnamed");
		expect(html).toContain("Engineering Manager");
		expect(html).toContain("Led the rewrite.");
		expect(html).toContain("90%");
		expect(html).toContain("https://www.linkedin.com/in/galal");
	});

	it("leaves out a profile without a handle", () => {
		expect(render("linkedin", findings(), { handle: null })).not.toContain("linkedin.com/in/");
	});

	it("shows GitHub's activity, repositories and pull requests", () => {
		const html = render("github", findings());
		expect(html).toContain("Past year activity");
		expect(html).toContain("Weekly");
		expect(html).toContain("A few merged");
		expect(html).toContain("1,240");
		expect(html).toContain("1 repository");
		expect(html).toContain("queue-kit");
		expect(html).toContain("412 commits");
		expect(html).toContain("config/prod.env");
		expect(html).toContain("30 of 48");
		expect(html).toContain("+48 -6 in 3 files, Mar 2026");
		expect(html).toContain("omar/retry");
		expect(html).toContain("Merged");
	});

	it("reads a GitHub with no calendar or open source", () => {
		const report = { ...GITHUB, activity: null, openSource: null, repositories: [] };
		const html = render(
			"github",
			findings({
				github: { found: { ...BASE, source: "github", report }, summary: null, flags: [] },
			}),
		);
		expect(html).not.toContain("Past year activity");
		expect(html).not.toContain("Pull requests");
	});

	it("says which source was skipped and why", () => {
		const report: GithubReport = { ...GITHUB, skipped: "no-github" };
		const html = render(
			"github",
			findings({
				github: { found: { ...BASE, source: "github", report }, summary: null, flags: [] },
			}),
		);
		expect(html).toContain("No GitHub given");
	});

	it("shows a skeleton while a source is being read, and says so once settled without one", () => {
		expect(render("cv", UNREAD, { reading: true })).toContain("Loading the page");
		expect(render("cv", UNREAD)).toContain("The CV was not read");
		expect(render("linkedin", UNREAD)).toContain("The profile was not read");
	});
});

describe("ApplicationAnalysisSkeleton", () => {
	it("says it is loading", () => {
		expect(renderInEnglish(<ApplicationAnalysisSkeleton />)).toContain("Loading the page");
	});
});
