import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { asApplicationId, asCvId, asInterviewId, asJobId, asUserId } from "@xhire/common";
import type { Interview, ListedApplication } from "@xhire/db/schemas";

import { ApplicationBoard } from "@/components/applications/board";
import { placeApplications } from "@/components/applications/standing";

/**
 * A candidate's applications as a board: a lane per stage, a card per application, each saying
 * where it stands, with the next step at hand when one waits on them. Every standing is here:
 * under analysis; an interview open, stopped partway, lapsed, finished; the assessment to do and in
 * review; and the technical interview open. Every stage shows, empty ones too, unless filtering
 * leaves only those holding a match; a long title; a job not named. Languages and themes come from
 * the toolbar.
 */
const meta = {
	title: "Applications/Board",
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="flex h-dvh flex-col bg-panel">
				<Story />
			</div>
		),
	],
} satisfies Meta;

export default meta;

/** A story of the board. */
type Story = StoryObj<typeof meta>;

/** A day, in ms: 24 × 60 × 60 × 1,000 = 86,400,000. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** When the story loads: the moment the board reads where each application stands. */
const NOW = Date.now();

/** The candidate. */
const CANDIDATE = asUserId("8a4e1f03-2b6c-4d9e-a5f7-1c3b5d7e9f0a");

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

/** The id of the application numbered `n`: 1 → …0001. */
function applicationIdOf(n: number) {
	return asApplicationId(`0b7c1e2a-3d4f-4a5b-8c6d-9e0f1a2b${String(n).padStart(4, "0")}`);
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
		userId: CANDIDATE,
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

/** A completed screening interview for the application numbered `n`, ended 3 days ago. */
function screenedOf(n: number): Interview {
	return interviewOf(n, "screening", {
		status: "completed",
		startedAt: NOW - 3 * DAY_MS,
		endedAt: NOW - 3 * DAY_MS,
		endReason: "covered",
	});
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
		submission: {
			applicationId: applicationIdOf(6),
			assignedAt: NOW - 2 * DAY_MS,
			openedAt: null,
			submittedAt: null,
			repositoryUrl: null,
			dormantAt: null,
		},
	}),
	applicationOf(7, "Machine Learning Engineer", {
		screening: screenedOf(7),
		submission: {
			applicationId: applicationIdOf(7),
			assignedAt: NOW - 4 * DAY_MS,
			openedAt: NOW - 4 * DAY_MS,
			submittedAt: NOW - DAY_MS,
			repositoryUrl: "https://github.com/galal/rate-limiter",
			dormantAt: null,
		},
	}),
	applicationOf(8, "Staff Software Engineer", {
		screening: screenedOf(8),
		submission: {
			applicationId: applicationIdOf(8),
			assignedAt: NOW - 8 * DAY_MS,
			openedAt: NOW - 8 * DAY_MS,
			submittedAt: NOW - 6 * DAY_MS,
			repositoryUrl: "https://github.com/galal/rate-limiter",
			dormantAt: null,
		},
		technical: interviewOf(8, "technical", {}),
	}),
];

/** Two applications, both still in their screening interview, with a long title and none. */
const FEW: ListedApplication[] = [
	applicationOf(9, "Senior Full Stack Engineer for the payments platform, Arabic and English", {
		screening: interviewOf(9, "screening", {}),
	}),
	applicationOf(10, null, { screening: interviewOf(10, "screening", { startedAt: NOW }) }),
];

/** Every standing, across the four stages. */
export const EveryStanding: Story = {
	render: () => (
		<ApplicationBoard placed={placeApplications(EVERY_STANDING, NOW)} filtered={false} />
	),
};

/** One stage holding any, the other lanes shown empty. */
export const EmptyStages: Story = {
	render: () => <ApplicationBoard placed={placeApplications(FEW, NOW)} filtered={false} />,
};

/** Filtered to one stage's matches: only the lane holding them. */
export const Filtered: Story = {
	render: () => <ApplicationBoard placed={placeApplications(FEW, NOW)} filtered />,
};
