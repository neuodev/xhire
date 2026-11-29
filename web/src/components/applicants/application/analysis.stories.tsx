import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { asApplicationId } from "@xhire/common";
import type { CvReport, GithubReport, LinkedinReport } from "@xhire/db/schemas";
import { times } from "remeda";

import type { Findings } from "@/applications/analysis";
import type { Flag } from "@/applications/overview";
import type { AnalysisView } from "@/components/applicants/application/address";
import {
	ApplicationAnalysis,
	ApplicationAnalysisSkeleton,
} from "@/components/applicants/application/analysis";

/**
 * An application's Candidate analysis tab, one view per source read: the CV, LinkedIn and GitHub
 * each read in full; with long content (a long summary, many recommendations and repositories);
 * without the profile's handle, or the seniority the job asks; read but with nothing in it; each
 * reason a source was skipped; a source not read, while analysis is still reading (its skeleton)
 * and once it is done; and the tab while it loads. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Applicants/Application/Analysis",
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="flex min-h-dvh flex-col bg-panel">
				<Story />
			</div>
		),
	],
} satisfies Meta;

export default meta;

/** A story of the tab. */
type Story = StoryObj<typeof meta>;

/** The application the analyses are of. */
const APPLICATION_ID = asApplicationId("0b6f2c9e-1d4a-4c8e-9f3b-5a7d2e1c4b60");

/** When analysis read the sources: 24 Oct 2026, 10:15 UTC. */
const READ_AT = Date.UTC(2026, 9, 24, 10, 15);

/** What every analysis records: its application, its algorithm's version, and when it was read. */
const BASE = { applicationId: APPLICATION_ID, version: 1, createdAt: READ_AT };

/** The CV's summary, as the stage writes it. */
const CV_SUMMARY =
	"Backend engineer at two fintech companies. Led the payments rewrite that cut settlement time from two days to four hours.";

/** A summary as long as the stage writes one at most, to see it wrap. */
const LONG_SUMMARY = [
	CV_SUMMARY,
	"Owned the ledger service for three years, then moved to the platform team, where he set up the deployment pipeline and the on-call rotation for eleven services.",
	"Lists measured outcomes for most roles, though the two most recent are thin on what he owned himself. No gap longer than three months since graduating in 2017.",
].join(" ");

/** LinkedIn's summary. */
const LINKEDIN_SUMMARY =
	"Profile matches the CV's dates and titles. Two recommendations from people he worked with, one from his direct manager.";

/** GitHub's summary. */
const GITHUB_SUMMARY =
	"Commits most weeks, mostly to his own queue library, which is well tested and documented. A few merged fixes to others' projects.";

/** A CV read in full. */
const CV: CvReport = {
	skipped: null,
	answers: {
		experience: { concrete: 0.72, general: 0.2, vague: 0.08 },
		"experience-relevance": { "same-role": 0.81, adjacent: 0.19 },
		accomplishments: { "measured-outcomes": 0.55, "some-outcomes": 0.4, duties: 0.05 },
		growth: { steady: 0.6, strong: 0.3, flat: 0.1 },
		gap: { none: 0.9, "6-to-12-months": 0.1 },
		seniority: { senior: 0.64, mid: 0.36 },
	},
	prompt: null,
};

/** A recommendation from his direct manager, specific to his work. */
const MANAGER = {
	writer: "Omar Khaled",
	headline: "Engineering Manager at Paymob",
	text: "Galal led the payments rewrite end to end. He wrote the plan, split it into steps the team could ship weekly, and cut settlement time from two days to four hours.",
	relationship: { "managed-directly": 0.9, teammate: 0.1 },
	quality: { specific: 0.7, relevant: 0.2, generic: 0.1 },
};

/** A recommendation that names no writer, which Clef did not judge. */
const UNNAMED = {
	writer: null,
	headline: null,
	text: "Great to work with.",
	relationship: null,
	quality: null,
};

/** The flags found on the LinkedIn. */
const LINKEDIN_FLAGS: readonly Flag[] = [
	{
		kind: "gap",
		details: { from: "2021-04", to: "2022-01", months: 9 },
		found: { tab: "analysis", view: "linkedin" },
	},
	{ kind: "no-photo", details: {}, found: { tab: "analysis", view: "linkedin" } },
];

/** A LinkedIn read in full, with a flag and two recommendations. */
const LINKEDIN: LinkedinReport = {
	skipped: null,
	flags: [
		{ flag: "gap", details: { from: "2021-04", to: "2022-01", months: 9 } },
		{ flag: "no-photo", details: {} },
	],
	recommendations: [MANAGER, UNNAMED],
	answers: {
		"timeline-match": { consistent: 0.85, "minor-differences": 0.15 },
		"titles-match": { "minor-differences": 0.6, consistent: 0.4 },
		activity: { engaged: 0.7, expert: 0.3 },
		photo: { casual: 1 },
	},
	prompt: null,
};

/** A repository's whole tree, a committed secret in it. */
const TREE = {
	files: 86,
	sourceFiles: 31,
	testFiles: 12,
	docsFiles: 3,
	ci: [".github/workflows/test.yml"],
	secrets: ["config/prod.env"],
	dependencyUpdates: true,
	securityPolicy: false,
	truncated: false,
};

/** A repository read closely: his queue library. */
const QUEUE_KIT: GithubReport["repositories"][number] = {
	name: "queue-kit",
	url: "https://github.com/galal-ahmed/queue-kit",
	summary: TREE,
	conventional: { level: "most", commits: 48, conventional: 30 },
	commits: 412,
	answers: {
		complexity: { library: 0.8, utility: 0.2 },
		structure: { deliberate: 0.7, conventional: 0.3 },
		testing: { thorough: 0.6, partial: 0.4 },
		docs: { usage: 0.75, thorough: 0.25 },
		"error-handling": { deliberate: 0.55, basic: 0.45 },
		security: { basic: 0.8, risky: 0.2 },
		commits: { logical: 0.9, mixed: 0.1 },
	},
	prompt: null,
};

/** A pull request merged into someone else's repository. */
const RETRY_LIMIT: NonNullable<GithubReport["openSource"]>["pullRequests"][number] = {
	title: "Add a retry limit to the consumer",
	url: "https://github.com/omar-khaled/retry/pull/1",
	repository: "omar-khaled/retry",
	stars: 1240,
	state: "merged",
	createdAt: Date.UTC(2026, 2, 10),
	additions: 48,
	deletions: 6,
	files: 3,
};

/** A GitHub read in full: active weekly, one repository read closely and two pull requests. */
const GITHUB: GithubReport = {
	skipped: null,
	activity: {
		year: { level: "weekly", activeDays: 160, contributions: 1240 },
		halfYear: { level: "daily", activeDays: 150, contributions: 700 },
	},
	pick: null,
	repositories: [QUEUE_KIT],
	openSource: {
		level: "occasional",
		pullRequestCount: 2,
		mergedCount: 1,
		issueCount: 0,
		pullRequests: [
			RETRY_LIMIT,
			{
				...RETRY_LIMIT,
				title: "Fix a typo in the README",
				url: "https://github.com/omar-khaled/retry/pull/2",
				state: "open",
				createdAt: Date.UTC(2026, 2, 11),
				additions: 1,
				deletions: 1,
				files: 1,
			},
		],
		issues: [],
		answers: { "kind-1": { feature: 0.7, fix: 0.3 }, "kind-2": { docs: 1 } },
		prompt: null,
	},
};

/** The flag found on the GitHub. */
const GITHUB_FLAGS: readonly Flag[] = [
	{ kind: "empty-github", details: {}, found: { tab: "analysis", view: "github" } },
];

/** Every source read in full, each with its summary and flags. */
const READ: Findings = {
	cv: { found: { ...BASE, source: "cv", report: CV }, summary: CV_SUMMARY },
	linkedin: {
		found: { ...BASE, source: "linkedin", report: LINKEDIN },
		summary: LINKEDIN_SUMMARY,
		flags: LINKEDIN_FLAGS,
	},
	github: {
		found: { ...BASE, source: "github", report: GITHUB },
		summary: GITHUB_SUMMARY,
		flags: [],
	},
};

/** How many repositories and pull requests the long stories have. */
const MANY = 8;

/** Who wrote the long stories' recommendations, one each. */
const WRITERS = [
	"Omar Khaled",
	"Karim Hassan",
	"Youssef Adel",
	"Mostafa Samir",
	"Tarek Fathy",
	"Hany Mahmoud",
	"Mahmoud Ezzat",
	"Sherif Nabil",
];

/**
 * Every source read with as much as it holds: a long summary each, 8 long recommendations, 8
 * repositories each with secrets, and 8 pull requests.
 */
const LONG: Findings = {
	cv: { ...READ.cv, summary: LONG_SUMMARY },
	linkedin: {
		found: {
			...BASE,
			source: "linkedin",
			report: {
				...LINKEDIN,
				recommendations: WRITERS.map((writer, index) => ({
					...MANAGER,
					writer,
					text: `Worked with Galal for ${index + 2} years. ${MANAGER.text} ${LONG_SUMMARY}`,
				})),
			},
		},
		summary: LONG_SUMMARY,
		flags: LINKEDIN_FLAGS,
	},
	github: {
		found: {
			...BASE,
			source: "github",
			report: {
				...GITHUB,
				repositories: times(MANY, (index) => ({
					...QUEUE_KIT,
					name: `payments-reconciliation-service-${index + 1}`,
					url: `https://github.com/galal-ahmed/payments-reconciliation-service-${index + 1}`,
					summary: { ...TREE, secrets: ["config/prod.env", "deploy/production/keys.json"] },
					commits: 1200 + index,
				})),
				openSource: {
					level: "regular",
					pullRequestCount: MANY,
					mergedCount: MANY,
					issueCount: 0,
					pullRequests: times(MANY, (index) => ({
						...RETRY_LIMIT,
						title: `Make the consumer's retry limit configurable per queue, part ${index + 1}`,
						url: `https://github.com/omar-khaled/retry/pull/${index + 1}`,
						additions: 1480 + index,
					})),
					issues: [],
					answers: {},
					prompt: null,
				},
			},
		},
		summary: LONG_SUMMARY,
		flags: [],
	},
};

/** A LinkedIn report with nothing in it: no flags, recommendations or answers. */
const EMPTY_LINKEDIN: LinkedinReport = {
	skipped: null,
	flags: [],
	recommendations: [],
	answers: {},
	prompt: null,
};

/** A GitHub report with nothing in it: no activity, repositories or work on others'. */
const EMPTY_GITHUB: GithubReport = {
	skipped: null,
	activity: null,
	pick: null,
	repositories: [],
	openSource: null,
};

/** Every source read and found empty, and no summary written yet. */
const EMPTY: Findings = {
	cv: { found: { ...BASE, source: "cv", report: { ...CV, answers: {} } }, summary: null },
	linkedin: {
		found: { ...BASE, source: "linkedin", report: EMPTY_LINKEDIN },
		summary: null,
		flags: [],
	},
	github: {
		found: { ...BASE, source: "github", report: EMPTY_GITHUB },
		summary: null,
		flags: GITHUB_FLAGS,
	},
};

/** No source read yet. */
const UNREAD: Findings = {
	cv: { found: null, summary: null },
	linkedin: { found: null, summary: null, flags: [] },
	github: { found: null, summary: null, flags: [] },
};

/** The CV skipped as `reason`, the others not read. */
function cvSkipped(reason: NonNullable<CvReport["skipped"]>): Findings {
	return {
		...UNREAD,
		cv: { found: { ...BASE, source: "cv", report: { ...CV, skipped: reason } }, summary: null },
	};
}

/** The LinkedIn skipped as `reason`, the others not read. */
function linkedinSkipped(reason: NonNullable<LinkedinReport["skipped"]>): Findings {
	return {
		...UNREAD,
		linkedin: {
			found: {
				...BASE,
				source: "linkedin",
				report: { ...EMPTY_LINKEDIN, skipped: reason },
			},
			summary: null,
			flags: [],
		},
	};
}

/** The GitHub skipped as `reason`, the others not read. */
function githubSkipped(reason: NonNullable<GithubReport["skipped"]>): Findings {
	return {
		...UNREAD,
		github: {
			found: { ...BASE, source: "github", report: { ...EMPTY_GITHUB, skipped: reason } },
			summary: null,
			flags: [],
		},
	};
}

/**
 * A view of the tab, as the page renders it: the applicant's handle on both sites, their CV, and a
 * job that asks for a senior, unless a story says otherwise.
 */
function View({
	view,
	findings,
	reading = false,
	handle = "galal-ahmed",
	asks = "senior",
}: {
	view: AnalysisView;
	findings: Findings;
	reading?: boolean;
	handle?: string | null;
	asks?: "senior" | null;
}) {
	return (
		<ApplicationAnalysis
			view={view}
			findings={findings}
			reading={reading}
			links={{ github: handle, linkedin: handle }}
			cv={{ src: "/cv.pdf", name: "galal-ahmed-cv.pdf" }}
			asks={asks}
		/>
	);
}

/** The CV read in full: its summary, Clef's answers, and the rail with the CV and the job's level. */
export const CvRead: Story = { render: () => <View view="cv" findings={READ} /> };

/** The CV under a summary as long as one runs. */
export const CvLong: Story = { render: () => <View view="cv" findings={LONG} /> };

/** The CV of a job that names no seniority: the job's level left out of the rail. */
export const CvNoSeniorityAsked: Story = {
	render: () => <View view="cv" findings={READ} asks={null} />,
};

/** The CV read, with no answers and no summary written yet. */
export const CvEmpty: Story = { render: () => <View view="cv" findings={EMPTY} /> };

/** A CV whose PDF would not open. */
export const CvUnreadable: Story = {
	render: () => <View view="cv" findings={cvSkipped("unreadable")} />,
};

/** A CV with no text in it, as a scan has. */
export const CvNoText: Story = { render: () => <View view="cv" findings={cvSkipped("empty")} /> };

/** The CV not read, analysis done: which, and why. */
export const CvUnread: Story = { render: () => <View view="cv" findings={UNREAD} /> };

/** The CV not read yet, analysis still reading: the view's skeleton. */
export const CvReading: Story = { render: () => <View view="cv" findings={UNREAD} reading /> };

/** LinkedIn read in full: its answers, flags and recommendations, the profile in the rail. */
export const LinkedinRead: Story = { render: () => <View view="linkedin" findings={READ} /> };

/** LinkedIn with 8 long recommendations under a long summary. */
export const LinkedinLong: Story = { render: () => <View view="linkedin" findings={LONG} /> };

/** LinkedIn without the applicant's handle: no profile in the rail. */
export const LinkedinNoHandle: Story = {
	render: () => <View view="linkedin" findings={READ} handle={null} />,
};

/** LinkedIn read and found empty: no answers, flags or recommendations. */
export const LinkedinEmpty: Story = { render: () => <View view="linkedin" findings={EMPTY} /> };

/** No LinkedIn given. */
export const LinkedinNotGiven: Story = {
	render: () => <View view="linkedin" findings={linkedinSkipped("no-linkedin")} />,
};

/** A LinkedIn we could not read. */
export const LinkedinUnreadable: Story = {
	render: () => <View view="linkedin" findings={linkedinSkipped("unreadable")} />,
};

/** LinkedIn not read, analysis done. */
export const LinkedinUnread: Story = { render: () => <View view="linkedin" findings={UNREAD} /> };

/** LinkedIn not read yet, analysis still reading: the view's skeleton. */
export const LinkedinReading: Story = {
	render: () => <View view="linkedin" findings={UNREAD} reading />,
};

/** GitHub read in full: activity, a repository read closely, and pull requests to others'. */
export const GithubRead: Story = { render: () => <View view="github" findings={READ} /> };

/** GitHub with 8 repositories and 8 pull requests, long names and titles. */
export const GithubLong: Story = { render: () => <View view="github" findings={LONG} /> };

/** GitHub without the applicant's handle: no profile in the rail. */
export const GithubNoHandle: Story = {
	render: () => <View view="github" findings={READ} handle={null} />,
};

/**
 * GitHub read and found empty: no activity, repositories or work on others' repositories, and
 * flagged so.
 */
export const GithubEmpty: Story = { render: () => <View view="github" findings={EMPTY} /> };

/** No GitHub given. */
export const GithubNotGiven: Story = {
	render: () => <View view="github" findings={githubSkipped("no-github")} />,
};

/** A GitHub that names no user. */
export const GithubUnreadable: Story = {
	render: () => <View view="github" findings={githubSkipped("unreadable")} />,
};

/** GitHub not read, analysis done. */
export const GithubUnread: Story = { render: () => <View view="github" findings={UNREAD} /> };

/** GitHub not read yet, analysis still reading: the view's skeleton. */
export const GithubReading: Story = {
	render: () => <View view="github" findings={UNREAD} reading />,
};

/** A view while it loads. */
export const Loading: Story = { render: () => <ApplicationAnalysisSkeleton /> };
