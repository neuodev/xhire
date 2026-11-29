import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import {
	asApplicationId,
	asJobId,
	asLocationId,
	asUserId,
	type JobId,
	STAGES,
	type Stage,
} from "@xhire/common";
import { type ApplicantProgress, NO_APPLICANT_FILTERS, type Page } from "@xhire/db/schemas";

import { Board } from "@/components/applicants/board";
import { type Display, PROPERTIES } from "@/components/applicants/display";
import type { ApplicantRow, Scope } from "@/components/applicants/list";
import type { Person } from "@/components/applicants/person";

/**
 * A job's applicants as a board: a lane per stage someone is at, a card per applicant opening
 * their application; the stages no one is at hidden, or listed under the hidden columns; every
 * property on the cards, or none; long names and a deleted account; and a lane with more to come,
 * whose next page fails, as Storybook has no server to read it from, and says so. Languages and
 * themes come from the toolbar.
 */
const meta = {
	title: "Applicants/Board",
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
		progress: { stage: "analysis", state: "analyzed", since: NOW - 2 * DAY_MS },
		person: personOf("Galal Ahmed", "GA", "#5e6ad2"),
		...changes,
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

/** The applicants under analysis. */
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

/** The applicants in their screening interview. */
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

/** The applicants at their technical interview. */
const TECHNICAL: ApplicantRow[] = [
	applicantOf(7, {
		person: personOf("Karim Adel", "KA", "#9b51e0"),
		experienceYears: 11,
		salaryMin: 60_000,
		salaryMax: 80_000,
		progress: progressAt("technical", "completed", DAY_MS),
	}),
];

/** A stage's page of `items`, the last unless `next` names the one after it. */
function pageOf(items: ApplicantRow[], next: string | null = null): Page<ApplicantRow> {
	return { items, next };
}

/** Each stage's first page, and how many are at it. */
type Lanes = { stages: Record<Stage, Page<ApplicantRow>>; counts: Record<Stage, number> };

/** Analysis, screening and technical hold applicants; no one is at the assessment yet. */
const SOME: Lanes = {
	stages: {
		analysis: pageOf(ANALYSIS),
		screening: pageOf(SCREENING),
		assessment: pageOf([]),
		technical: pageOf(TECHNICAL),
	},
	counts: { analysis: 3, screening: 3, assessment: 0, technical: 1 },
};

/** How many are under analysis on the busy board: far more than its first page. */
const BUSY_ANALYSIS = 1240;

/** The busy board's first page under analysis: 20 applicants, more to come. */
const FIRST_PAGE = 20;

/** Every stage holds someone, analysis far more than its first page, so its end reads on. */
const BUSY: Lanes = {
	stages: {
		analysis: pageOf(
			Array.from({ length: FIRST_PAGE }, (_, index) =>
				applicantOf(index + 10, {
					person: personOf(`Ahmed Ali ${index + 1}`, "AA", "#5e6ad2"),
					progress: progressAt("analysis", "analyzed", index * DAY_MS),
				}),
			),
			"cursor-after-20",
		),
		screening: pageOf(SCREENING),
		assessment: pageOf([
			applicantOf(8, {
				person: personOf("Hesham Samir", "HS", "#26b5ce"),
				progress: progressAt("assessment", "submitted", 2 * DAY_MS),
			}),
			applicantOf(9, {
				person: personOf("Tarek Fathy", "TF", "#4cb782"),
				progress: progressAt("assessment", "evaluated", 4 * DAY_MS),
			}),
		]),
		technical: pageOf(TECHNICAL),
	},
	counts: { analysis: BUSY_ANALYSIS, screening: 3, assessment: 2, technical: 1 },
};

/** The display the board is drawn in: all but time in stage. */
const DISPLAY: Display = {
	layout: "columns",
	grouping: "stage",
	sort: "newest",
	empty: false,
	properties: PROPERTIES.filter((property) => property !== "time"),
};

/** What the board reads: the job, newest first, nothing filtered or searched. */
function scopeOf(jobId: JobId): Scope {
	return { jobId, sort: DISPLAY.sort, filters: NO_APPLICANT_FILTERS, query: "" };
}

/** The board of `lanes`, empty stages listed with `empty`, its cards showing `properties`. */
function SampleBoard({
	lanes,
	empty,
	properties,
}: {
	lanes: Lanes;
	empty: boolean;
	properties: Display["properties"];
}) {
	return (
		<Board
			scope={scopeOf(JOB)}
			counts={lanes.counts}
			stages={lanes.stages}
			reading={STAGES.join()}
			empty={empty}
			properties={properties}
		/>
	);
}

/** Three lanes, the assessment no one is at hidden. */
export const Lanes: Story = {
	render: () => <SampleBoard lanes={SOME} empty={false} properties={DISPLAY.properties} />,
};

/** The assessment no one is at listed under the hidden columns. */
export const EmptyStagesShown: Story = {
	render: () => <SampleBoard lanes={SOME} empty properties={DISPLAY.properties} />,
};

/** Every property on the cards, time in stage too. */
export const EveryProperty: Story = {
	render: () => <SampleBoard lanes={SOME} empty={false} properties={[...PROPERTIES]} />,
};

/** No property: each card only its mark, name and photo. */
export const NoProperty: Story = {
	render: () => <SampleBoard lanes={SOME} empty={false} properties={[]} />,
};

/**
 * Every stage holding someone, 1,240 under analysis: its lane scrolls on its own, and its end
 * asks for the next page, which fails here and says so.
 */
export const ManyApplicants: Story = {
	render: () => <SampleBoard lanes={BUSY} empty properties={DISPLAY.properties} />,
};
