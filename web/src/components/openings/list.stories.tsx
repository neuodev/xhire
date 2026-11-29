import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { asJobId, asOrgId, asSkillId, asUserId, type JobId } from "@xhire/common";
import type { ChosenSkill, JobPage, ListedJob } from "@xhire/db/schemas";

import { Openings } from "@/components/openings/list";
import { type ChosenFilters, NOTHING_CHOSEN } from "@/components/openings/query";

/**
 * The open jobs a candidate browses, under their bar of filters: a page of them, with a long title
 * and a job with no skills; a page with more after it, whose skeleton rows stay as Storybook has
 * no server to read the next page from; filtered with nothing matching; and the page while no job
 * is open at all. Changing a filter asks the page for its jobs again, which Storybook leaves as
 * they are. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Openings/List",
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

/** A story of the openings. */
type Story = StoryObj<typeof meta>;

/** A day, in ms: 24 × 60 × 60 × 1,000 = 86,400,000. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** When the first job went live, in ms since the epoch: 26 Oct 2026, 11:37 UTC. */
const PUBLISHED_AT = 1_793_014_620_000;

/** A skill named `name` in English, with no logo. */
function skillOf(id: string, name: string): ChosenSkill {
	return { id: asSkillId(id), name: { ar: null, en: name }, iconUrl: null };
}

/** The skills the jobs ask for. */
const SKILLS: ChosenSkill[] = [
	skillOf("8c9d0e1f-2a3b-4c4d-8e5f-a6b7c8d9e0f1", "TypeScript"),
	skillOf("9d0e1f2a-3b4c-4d5e-9f6a-b7c8d9e0f1a2", "React"),
	skillOf("0e1f2a3b-4c5d-4e6f-8a7b-c8d9e0f1a2b3", "Node.js"),
	skillOf("1f2a3b4c-5d6e-4f7a-9b8c-d9e0f1a2b3c4", "PostgreSQL"),
	skillOf("2a3b4c5d-6e7f-4a8b-8c9d-e0f1a2b3c4d5", "Docker"),
];

/** The id of the job numbered `n`: 1 → …0001. */
function jobIdOf(n: number): JobId {
	return asJobId(`6b1f0c4e-2d3a-4f5b-9c8d-7e6f5a4b${String(n).padStart(4, "0")}`);
}

/**
 * The open job numbered `n`, titled `role`, senior, full-time and hybrid, asking for every skill,
 * published `n` days before the first, unless changed.
 */
function jobOf(n: number, role: string, changes: Partial<ListedJob>): ListedJob {
	const at = PUBLISHED_AT - n * DAY_MS;
	return {
		id: jobIdOf(n),
		orgId: asOrgId("7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f"),
		code: `aB3d${String(n).padStart(3, "0")}`,
		createdBy: asUserId("3c7e9a1b-5d2f-4b8c-a6e0-1f4d7b2c9e5a"),
		status: "open",
		role,
		description: null,
		seniority: "senior",
		employmentType: "full-time",
		workplace: "hybrid",
		locationId: null,
		assessmentId: null,
		questionId: null,
		createdAt: at,
		updatedAt: at,
		publishedAt: at,
		closedAt: null,
		skills: SKILLS,
		...changes,
	};
}

/** A page of open jobs. */
const JOBS: ListedJob[] = [
	jobOf(0, "Senior Full Stack Engineer", {}),
	jobOf(1, "Backend Engineer", {
		seniority: "mid",
		workplace: "remote",
		skills: SKILLS.slice(2, 4),
	}),
	jobOf(2, "Senior Full Stack Engineer for the payments platform, Arabic and English", {
		employmentType: "contract",
	}),
	jobOf(3, "Site Reliability Engineer", { seniority: "lead", workplace: "on-site", skills: [] }),
];

/** The openings from their first `page`, under the filters `chosen`. */
function Page({ page, chosen = NOTHING_CHOSEN }: { page: JobPage; chosen?: ChosenFilters }) {
	return <Openings initial={page} chosen={chosen} />;
}

/** A page of jobs, the last. */
export const Jobs: Story = { render: () => <Page page={{ jobs: JOBS, next: null }} /> };

/** A page with more after it: its skeleton rows at the end. */
export const MoreToCome: Story = {
	render: () => <Page page={{ jobs: JOBS, next: jobIdOf(4) }} />,
};

/** Principal remote jobs, which none is: the line saying so under the filters. */
export const NoMatch: Story = {
	render: () => (
		<Page
			page={{ jobs: [], next: null }}
			chosen={{ ...NOTHING_CHOSEN, seniorities: ["principal"], workplaces: ["remote"] }}
		/>
	),
};

/** No job open at all: the page introducing the jobs, without filters. */
export const NoOpenings: Story = { render: () => <Page page={{ jobs: [], next: null }} /> };
