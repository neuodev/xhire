import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { asApplicationId, asCvId, asInterviewId, asJobId, asUserId } from "@xhire/common";
import type { Interview, ListedApplication } from "@xhire/db/schemas";
import { userEvent } from "storybook/test";

import { type ApplicationFilters, NO_APPLICATION_FILTERS } from "@/components/applications/query";
import { ApplicationViews } from "@/components/applications/views";

/**
 * A candidate's applications under the navbar, the filter button and the view switch at its end:
 * as a list grouped by stage, or as a board, whose display menu shows or hides the stages holding
 * none; filtered, the filters as chips; and no application matching the filters. Switching the
 * view or filtering applies at once, as on the page. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Applications/Views",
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

/** A story of the views. */
type Story = StoryObj<typeof meta>;

/** A day, in ms: 24 × 60 × 60 × 1,000 = 86,400,000. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** When the story loads: the moment the page reads where each application stands. */
const NOW = Date.now();

/** The candidate. */
const CANDIDATE = asUserId("user_2StorybookCandidate");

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

/**
 * The application numbered `n`, to a senior full-time hybrid job titled `role`, under analysis,
 * unless changed.
 */
function applicationOf(
	n: number,
	role: string,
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

/**
 * Five applications: one under analysis, one with its screening interview open, one finished and
 * assigned its assessment, one in review; no technical interview yet.
 */
const APPLICATIONS: ListedApplication[] = [
	applicationOf(1, "Senior Full Stack Engineer", {}),
	applicationOf(2, "Backend Engineer", { screening: interviewOf(2, "screening", {}) }),
	applicationOf(3, "Mobile Engineer", { screening: screenedOf(3) }),
	applicationOf(4, "Site Reliability Engineer", {
		screening: screenedOf(4),
		submission: {
			applicationId: applicationIdOf(4),
			assignedAt: NOW - 2 * DAY_MS,
			openedAt: null,
			submittedAt: null,
			repositoryUrl: null,
			dormantAt: null,
		},
	}),
	applicationOf(5, "Machine Learning Engineer", {
		screening: screenedOf(5),
		submission: {
			applicationId: applicationIdOf(5),
			assignedAt: NOW - 4 * DAY_MS,
			openedAt: NOW - 4 * DAY_MS,
			submittedAt: NOW - DAY_MS,
			repositoryUrl: "https://github.com/galal/rate-limiter",
			dormantAt: null,
		},
	}),
];

/** The page in `initial`'s view, the empty stages from `empty`, filtered by `filters`. */
function Views({
	initial,
	empty = false,
	filters = NO_APPLICATION_FILTERS,
}: {
	initial: "list" | "columns";
	empty?: boolean;
	filters?: ApplicationFilters;
}) {
	return (
		<ApplicationViews
			applications={APPLICATIONS}
			now={NOW}
			initial={initial}
			empty={empty}
			filters={filters}
		/>
	);
}

/** As a list grouped by stage; no display menu, as the list only groups stages holding any. */
export const List: Story = { render: () => <Views initial="list" /> };

/** As a board, the technical interview, holding none, hidden. */
export const Board: Story = { render: () => <Views initial="columns" /> };

/** As a board, the technical interview listed under the hidden columns. */
export const BoardEmptyShown: Story = { render: () => <Views initial="columns" empty /> };

/** The board's display menu open, to show or hide the stages holding none. */
export const BoardDisplayOpen: Story = {
	render: () => <Views initial="columns" />,
	play: async ({ canvasElement }) => {
		const button = canvasElement.querySelector<HTMLElement>('[data-track="display-applications"]');
		if (button === null) throw new Error("The display button is not drawn");
		await userEvent.click(button);
	},
};

/** Those to do, the filter as a chip under the navbar. */
export const Filtered: Story = {
	render: () => <Views initial="list" filters={{ stages: [], statuses: ["todo"] }} />,
};

/** No application at the technical interview: the page saying so, with the button clearing it. */
export const NoFilterMatch: Story = {
	render: () => <Views initial="list" filters={{ stages: ["technical"], statuses: [] }} />,
};
