import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { asApplicationId, asJobId, asLocationId, asUserId, type Stage } from "@xhire/common";
import {
	type ApplicantFilters,
	type ApplicantPlace,
	type ApplicantProgress,
	NO_APPLICANT_FILTERS,
	type Page,
} from "@xhire/db/schemas";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { userEvent, within } from "storybook/test";

import { type Display, PROPERTIES } from "@/components/applicants/display";
import { ApplicantList, type ApplicantRow, StagesSkeleton } from "@/components/applicants/list";
import type { Person } from "@/components/applicants/person";
import { JobTabsSkeleton } from "@/components/applicants/tabs";
import { Navbar } from "@/components/navbar";
import type { ApplicantsView } from "@/server/applicants";

/** The job's title, as its crumb names it. */
const ROLE = "Senior Backend Engineer";

/**
 * A job's applicants under its tabs: grouped by stage, the empty stages hidden or shown; in one
 * list; on the board; every property shown; filtered, the filters as chips; no one matching the
 * filters; many, a stage reading its next page as its end scrolls into view; no one applied to an
 * open job or a closed one; the stages while they load; and a reading that failed. Storybook has
 * no server, so whatever the page reads again (another grouping, order or filter, a search, the
 * next page) fails, and the page says so: the Failed story searches a name to show it. Languages
 * and themes come from the toolbar.
 */
const meta = {
	title: "Applicants/List",
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<JobPage>
				<Story />
			</JobPage>
		),
	],
} satisfies Meta;

/**
 * The job's applicants' page around the list, as app/r/(shell)/jobs/[id]/applicants/page.tsx lays
 * it out in the panel, which scrolls: the navbar, the job's crumbs in it, over the list; a board
 * fixes the page to the panel's height, so its lanes scroll on their own.
 */
function JobPage({ children }: { children: ReactNode }) {
	const t = useTranslations("sidebar");
	return (
		<div className="h-dvh overflow-y-auto bg-panel">
			<div className="flex min-h-full shrink-0 flex-col has-data-board:h-full">
				<Navbar crumbs={[{ label: t("jobs"), href: "/r/jobs" }, { label: ROLE }]} />
				{children}
			</div>
		</div>
	);
}

export default meta;

/** A story of the list. */
type Story = StoryObj<typeof meta>;

/** A minute, in ms: 60 × 1,000 = 60,000. */
const MINUTE_MS = 60 * 1000;

/** An hour, in ms: 60 × 60,000 = 3,600,000. */
const HOUR_MS = 60 * MINUTE_MS;

/** A day, in ms: 24 × 3,600,000 = 86,400,000. */
const DAY_MS = 24 * HOUR_MS;

/** When the story loads, so the time each applicant has been at their stage stays the same. */
const NOW = Date.now();

/** When they applied, in ms since the epoch: 26 Oct 2026, 11:37 UTC. */
const APPLIED_AT = 1_793_014_620_000;

/** The job they applied to. */
const JOB = asJobId("6b1f0c4e-2d3a-4f5b-9c8d-7e6f5a4b3c2d");

/** The job's public link while it is open. */
const LINK = "https://xhire.net/jobs/aB3dE5f";

/** Cairo, as the place filter lists it. */
const CAIRO: ApplicantPlace = {
	id: asLocationId("1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d"),
	name: { ar: null, en: "Cairo" },
};

/** The places the job's applicants live in, most lived in first. */
const PLACES: ApplicantPlace[] = [
	CAIRO,
	{ id: asLocationId("2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e"), name: { ar: null, en: "Giza" } },
	{
		id: asLocationId("3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f"),
		name: { ar: null, en: "Alexandria" },
	},
];

/** A photo standing for a candidate's: their initials on a disc of `color`, as an SVG. */
function photoOf(initials: string, color: string): string {
	return `data:image/svg+xml,${encodeURIComponent(
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${color}"/><text x="32" y="41" font-family="sans-serif" font-size="26" font-weight="600" fill="#fff" text-anchor="middle">${initials}</text></svg>`,
	)}`;
}

/** A candidate named `name`, with a photo of their initials. */
function personOf(name: string, initials: string, color: string): Person {
	return {
		name,
		email: `${initials.toLowerCase()}@example.com`,
		imageUrl: photoOf(initials, color),
	};
}

/** Progress at `stage`, in `state`, for `ago` ms. */
function progressAt(
	stage: Stage,
	state: ApplicantProgress["state"],
	ago: number,
): ApplicantProgress {
	return { stage, state, since: NOW - ago };
}

/**
 * An applicant numbered `n` (1 → the id ending …0001), in Nasr City, Cairo, with 6 years and asking
 * 20K–30K, unless changed.
 */
function applicantOf(n: number, changes: Partial<ApplicantRow>): ApplicantRow {
	const id = String(n).padStart(4, "0");
	return {
		id: asApplicationId(`0b7c1e2a-3d4f-4a5b-8c6d-9e0f1a2b${id}`),
		jobId: JOB,
		userId: asUserId(`user_2Applicant${id}`),
		salaryMin: 20_000,
		salaryMax: 30_000,
		createdAt: APPLIED_AT,
		location: {
			id: asLocationId("4e5f6a7b-8c9d-4e0f-a1b2-c3d4e5f6a7b8"),
			name: { ar: null, en: "Nasr City" },
			parent: { name: { ar: null, en: "Cairo" } },
		},
		experienceYears: 6,
		progress: progressAt("analysis", "analyzed", 2 * DAY_MS),
		person: personOf("Galal Ahmed", "GA", "#5e6ad2"),
		...changes,
	};
}

/** The applicants under analysis: one being read, one flagged, a deleted account. */
const ANALYSIS: ApplicantRow[] = [
	applicantOf(1, { progress: progressAt("analysis", "reading", 12 * MINUTE_MS) }),
	applicantOf(2, {
		person: personOf("Omar Khaled", "OK", "#26b5ce"),
		experienceYears: null,
		salaryMin: 12_000,
		salaryMax: 12_000,
		progress: progressAt("analysis", "flagged", DAY_MS),
	}),
	applicantOf(3, { person: null, progress: progressAt("analysis", "analyzed", 3 * DAY_MS) }),
];

/** The applicants in their screening interview: a long name, an email only, one who lapsed. */
const SCREENING: ApplicantRow[] = [
	applicantOf(4, {
		person: personOf("Abdelrahman Mohamed Abdelaziz Elsayed Abdelmoneim Elshafei", "AM", "#f2994a"),
		location: {
			id: asLocationId("5f6a7b8c-9d0e-4f1a-b2c3-d4e5f6a7b8c9"),
			name: { ar: null, en: "Sidi Gaber" },
			parent: { name: { ar: null, en: "Alexandria" } },
		},
		progress: { stage: "screening", state: "inviting", since: null },
	}),
	applicantOf(5, {
		person: {
			name: null,
			email: "youssef.ibrahim@example.com",
			imageUrl: photoOf("YI", "#4cb782"),
		},
		progress: progressAt("screening", "started", 5 * HOUR_MS),
	}),
	applicantOf(6, {
		person: personOf("Mostafa Hassan", "MH", "#eb5757"),
		progress: progressAt("screening", "expired", 9 * DAY_MS),
	}),
];

/** The applicant at their technical interview. */
const TECHNICAL: ApplicantRow[] = [
	applicantOf(7, {
		person: personOf("Karim Adel", "KA", "#9b51e0"),
		experienceYears: 11,
		salaryMin: 60_000,
		salaryMax: 80_000,
		progress: progressAt("technical", "completed", DAY_MS),
	}),
];

/** A page of `items`, the last unless `next` names the one after it. */
function pageOf(items: ApplicantRow[], next: string | null = null): Page<ApplicantRow> {
	return { items, next };
}

/** How many are at each stage: three under analysis and in screening, one at the technical. */
const COUNTS: Record<Stage, number> = { analysis: 3, screening: 3, assessment: 0, technical: 1 };

/** How many applied to the job: 3 + 3 + 0 + 1 = 7. */
const COUNT = 7;

/** The page's reading by stage: no one at the assessment yet. */
const BY_STAGE: ApplicantsView = {
	counts: COUNTS,
	grouping: "stage",
	stages: {
		analysis: pageOf(ANALYSIS),
		screening: pageOf(SCREENING),
		assessment: pageOf([]),
		technical: pageOf(TECHNICAL),
	},
};

/** The page's reading in one list, the newest first. */
const UNGROUPED: ApplicantsView = {
	counts: COUNTS,
	grouping: "none",
	all: pageOf([...TECHNICAL, ...SCREENING, ...ANALYSIS]),
};

/** The display until the recruiter changes it: a list by stage, newest first, all but time. */
const DEFAULT: Display = {
	layout: "list",
	grouping: "stage",
	sort: "newest",
	empty: false,
	properties: PROPERTIES.filter((property) => property !== "time"),
};

/** The page of the job's applicants, as read in `display` and `filters`; open unless `link` is null. */
function Applicants({
	initial,
	display = DEFAULT,
	filters = NO_APPLICANT_FILTERS,
	count = COUNT,
	link = LINK,
}: {
	initial: ApplicantsView;
	display?: Display;
	filters?: ApplicantFilters;
	count?: number;
	link?: string | null;
}) {
	return (
		<ApplicantList
			jobId={JOB}
			count={count}
			places={PLACES}
			initial={initial}
			filters={filters}
			display={display}
			link={link}
		/>
	);
}

/** Grouped by stage, the latest first, the assessment no one is at hidden. */
export const ByStage: Story = { render: () => <Applicants initial={BY_STAGE} /> };

/** Grouped by stage, the assessment no one is at shown, its picture saying so. */
export const EmptyStagesShown: Story = {
	render: () => <Applicants initial={BY_STAGE} display={{ ...DEFAULT, empty: true }} />,
};

/** Every applicant in one list. */
export const Ungrouped: Story = {
	render: () => <Applicants initial={UNGROUPED} display={{ ...DEFAULT, grouping: "none" }} />,
};

/** On the board, a lane per stage someone is at. */
export const Board: Story = {
	render: () => <Applicants initial={BY_STAGE} display={{ ...DEFAULT, layout: "columns" }} />,
};

/** Every property on the lines, time in stage too. */
export const EveryProperty: Story = {
	render: () => (
		<Applicants initial={BY_STAGE} display={{ ...DEFAULT, properties: [...PROPERTIES] }} />
	),
};

/** No property: each line only the applicant's mark, photo and name. */
export const NoProperty: Story = {
	render: () => <Applicants initial={BY_STAGE} display={{ ...DEFAULT, properties: [] }} />,
};

/** Those in Cairo under way, the filters as chips under the tabs. */
export const Filtered: Story = {
	render: () => (
		<Applicants
			initial={{
				counts: { analysis: 1, screening: 1, assessment: 0, technical: 0 },
				grouping: "stage",
				stages: {
					analysis: pageOf(ANALYSIS.slice(0, 1)),
					screening: pageOf(SCREENING.slice(1, 2)),
					assessment: pageOf([]),
					technical: pageOf([]),
				},
			}}
			filters={{ ...NO_APPLICANT_FILTERS, places: [CAIRO.id], statuses: ["in-progress"] }}
		/>
	),
};

/** No one matches the filters: the page saying so, with the button clearing them. */
export const NoFilterMatch: Story = {
	render: () => (
		<Applicants
			initial={{
				counts: { analysis: 0, screening: 0, assessment: 0, technical: 0 },
				grouping: "stage",
				stages: {
					analysis: pageOf([]),
					screening: pageOf([]),
					assessment: pageOf([]),
					technical: pageOf([]),
				},
			}}
			filters={{ ...NO_APPLICANT_FILTERS, experience: ["10-plus"], salary: ["under-10k"] }}
		/>
	),
};

/** How many are under analysis on a busy job: far more than its first page. */
const BUSY_ANALYSIS = 1240;

/** The busy job's first page under analysis. */
const FIRST_PAGE = 20;

/** A busy job's first page under analysis: 20 applicants, more to come. */
const BUSY_PAGE: ApplicantRow[] = Array.from({ length: FIRST_PAGE }, (_, index) =>
	applicantOf(index + 10, {
		person: personOf(`Ahmed Ali ${index + 1}`, "AA", "#5e6ad2"),
		progress: progressAt("analysis", "analyzed", index * DAY_MS),
	}),
);

/**
 * 1,244 applicants, 1,240 under analysis: its end asks for the next page as it scrolls into
 * view, which fails here and says so, with a way to try again.
 */
export const ManyApplicants: Story = {
	render: () => (
		<Applicants
			count={BUSY_ANALYSIS + SCREENING.length + TECHNICAL.length}
			initial={{
				counts: { analysis: BUSY_ANALYSIS, screening: 3, assessment: 0, technical: 1 },
				grouping: "stage",
				stages: {
					analysis: pageOf(BUSY_PAGE, "cursor-after-20"),
					screening: pageOf(SCREENING),
					assessment: pageOf([]),
					technical: pageOf(TECHNICAL),
				},
			}}
		/>
	),
};

/** The reading of a job no one applied to. */
const NOBODY: ApplicantsView = {
	counts: { analysis: 0, screening: 0, assessment: 0, technical: 0 },
	grouping: "stage",
	stages: {
		analysis: pageOf([]),
		screening: pageOf([]),
		assessment: pageOf([]),
		technical: pageOf([]),
	},
};

/** No one applied to the open job yet: its picture, and the button copying its link. */
export const NoApplicantsOpen: Story = {
	render: () => <Applicants initial={NOBODY} count={0} />,
};

/** The job closed with no one applied: a padlock, and nothing to do. */
export const NoApplicantsClosed: Story = {
	render: () => <Applicants initial={NOBODY} count={0} link={null} />,
};

/** The stages while they load, under the tabs' own skeleton. */
export const Loading: Story = {
	render: () => (
		<>
			<JobTabsSkeleton current="applicants" />
			<StagesSkeleton />
		</>
	),
};

/**
 * A name searched (⌘F, then typing), which the server runs: it cannot be reached here, so the
 * stages give way to their skeleton, then to the line saying the applicants could not be read.
 */
export const Failed: Story = {
	render: () => <Applicants initial={BY_STAGE} />,
	play: async ({ canvasElement }) => {
		await userEvent.keyboard("{Control>}f{/Control}");
		const search = await within(canvasElement).findByRole("searchbox");
		await userEvent.type(search, "Galal");
	},
};
