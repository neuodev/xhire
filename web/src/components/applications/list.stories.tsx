import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { asApplicationId, asCvId, asInterviewId, asJobId, asUserId } from "@xhire/common";
import type { AssessmentSubmission, Interview, ListedApplication } from "@xhire/db/schemas";

import { ApplicationList, NoApplications } from "@/components/applications/list";
import { placeApplications } from "@/components/applications/standing";

/**
 * A candidate's applications as a list grouped by stage, the latest stage first: every standing
 * across the four stages, each row with its next step when one waits; a single stage, with a long
 * title and a job not named, the other stages shown empty, or left out while filtering; and the
 * page while they have applied to nothing. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Applications/List",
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

/** A story of the list. */
type Story = StoryObj<typeof meta>;

/** A day, in ms: 24 × 60 × 60 × 1,000 = 86,400,000. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** When the story loads: the moment the list reads where each application stands. */
const NOW = Date.now();

/** The id of the application numbered `n`: 1 → …0001. */
function applicationIdOf(n: number) {
	return asApplicationId(`0b7c1e2a-3d4f-4a5b-8c6d-9e0f1a2b${String(n).padStart(4, "0")}`);
}

/**
 * An interview of `kind` for the application numbered `n`, invited 2 days ago and open for 5 more
 * days, unless changed.
 */
function interviewOf(n: number, kind: Interview["kind"], changes: Partial<Interview>): Interview {
	const id = String(n).padStart(4, "0");
	return {
		id: asInterviewId(`7d8e9f0a-1b2c-4d3e-8f4a-5b6c7d8e${id}`),
		applicationId: applicationIdOf(n),
		kind,
		status: "invited",
		plan: `applications/${id}/interviews/${kind}/plan.json`,
		invitedAt: NOW - 2 * DAY_MS,
		expiresAt: NOW + 5 * DAY_MS,
		openedAt: null,
		joinedAt: null,
		rejoinedAt: null,
		startedAt: null,
		leftAt: null,
		endedAt: null,
		endReason: null,
		video: null,
		...changes,
	};
}

/** A completed screening interview for the application numbered `n`, ended 3 days ago. */
function screenedOf(n: number): Interview {
	return interviewOf(n, "screening", {
		status: "completed",
		startedAt: NOW - 3 * DAY_MS,
		endedAt: NOW - 3 * DAY_MS,
		endReason: "covered",
	});
}

/** The assessment assigned to the application numbered `n` 4 days ago, handed in `submittedAt`. */
function submissionOf(n: number, submittedAt: number | null): AssessmentSubmission {
	return {
		applicationId: applicationIdOf(n),
		assignedAt: NOW - 4 * DAY_MS,
		openedAt: NOW - 4 * DAY_MS,
		submittedAt,
		repositoryUrl: submittedAt === null ? null : "https://github.com/galal/rate-limiter",
		dormantAt: null,
	};
}

/**
 * The application numbered `n`, to a senior full-time hybrid job titled `role`, under analysis,
 * unless changed.
 */
function applicationOf(
	n: number,
	role: string | null,
	changes: Partial<ListedApplication>,
): ListedApplication {
	const id = String(n).padStart(4, "0");
	return {
		id: applicationIdOf(n),
		jobId: asJobId(`6b1f0c4e-2d3a-4f5b-9c8d-7e6f5a4b${id}`),
		userId: asUserId("8a4e1f03-2b6c-4d9e-a5f7-1c3b5d7e9f0a"),
		cvId: asCvId("8e9f0a1b-2c3d-4e4f-9a5b-6c7d8e9f0a1b"),
		salaryMin: 20_000,
		salaryMax: 30_000,
		createdAt: NOW - 10 * DAY_MS,
		stage: "analysis",
		state: "reading",
		since: NOW - 10 * DAY_MS,
		job: {
			id: asJobId(`6b1f0c4e-2d3a-4f5b-9c8d-7e6f5a4b${id}`),
			code: `aB3d${id.slice(1)}`,
			status: "open",
			role,
			seniority: "senior",
			employmentType: "full-time",
			workplace: "hybrid",
		},
		cvName: "galal-ahmed-cv.pdf",
		screening: null,
		submission: null,
		technical: null,
		...changes,
	};
}

/** An application in every standing there is. */
const EVERY_STANDING: ListedApplication[] = [
	applicationOf(1, "Senior Full Stack Engineer", {}),
	applicationOf(2, "Backend Engineer", { screening: interviewOf(2, "screening", {}) }),
	applicationOf(3, "Platform Engineer", {
		screening: interviewOf(3, "screening", { startedAt: NOW - DAY_MS }),
	}),
	applicationOf(4, "Data Engineer", {
		screening: interviewOf(4, "screening", {
			status: "dormant",
			expiresAt: NOW - DAY_MS,
			endedAt: NOW - DAY_MS,
		}),
	}),
	applicationOf(5, "Mobile Engineer", { screening: screenedOf(5) }),
	applicationOf(6, "Site Reliability Engineer", {
		screening: screenedOf(6),
		submission: submissionOf(6, null),
	}),
	applicationOf(7, "Machine Learning Engineer", {
		screening: screenedOf(7),
		submission: submissionOf(7, NOW - DAY_MS),
	}),
	applicationOf(8, "Staff Software Engineer", {
		screening: screenedOf(8),
		submission: submissionOf(8, NOW - 3 * DAY_MS),
		technical: interviewOf(8, "technical", { startedAt: NOW - DAY_MS }),
	}),
	applicationOf(9, "Principal Engineer", {
		screening: screenedOf(9),
		submission: submissionOf(9, NOW - 3 * DAY_MS),
		technical: interviewOf(9, "technical", {
			status: "completed",
			startedAt: NOW - DAY_MS,
			endedAt: NOW - DAY_MS,
			endReason: "covered",
		}),
	}),
];

/** Two applications under analysis: a long title, and a job not named. */
const ONE_STAGE: ListedApplication[] = [
	applicationOf(10, "Senior Full Stack Engineer for the payments platform, Arabic and English", {}),
	applicationOf(11, null, {}),
];

/** Every standing, a section per stage, the technical interview first. */
export const EveryStanding: Story = {
	render: () => (
		<ApplicationList placed={placeApplications(EVERY_STANDING, NOW)} filtered={false} />
	),
};

/** One stage holding any: the others' sections still shown, empty. */
export const OneStage: Story = {
	render: () => <ApplicationList placed={placeApplications(ONE_STAGE, NOW)} filtered={false} />,
};

/** Filtered to one stage's matches: the others leave no section. */
export const Filtered: Story = {
	render: () => <ApplicationList placed={placeApplications(ONE_STAGE, NOW)} filtered />,
};

/** Applied to nothing yet: the page saying so, and the way to the jobs. */
export const NoApplication: Story = { render: () => <NoApplications /> };
