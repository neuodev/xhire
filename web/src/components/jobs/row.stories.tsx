import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { asJobId, asSkillId } from "@xhire/common";
import type { ChosenSkill, ListedJob } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";

import { Properties, Property, PropertyCard } from "@/components/common/document";
import { ListRows, RowDate, rowVariants } from "@/components/common/list";
import {
	Basics,
	JobStatus,
	JobStatusValue,
	jobDay,
	RowBasics,
	RowSkills,
	RowTitle,
	Skills,
	Title,
} from "@/components/jobs/row";

/**
 * The parts of a job shown in a list, shared by the recruiter's jobs, the candidate's openings and
 * the agent's job cards: as a list's 36px lines, as a card's title, basics and skills, and its
 * status as a property's value. The jobs are open, a draft not named yet with none of its basics,
 * a closed one, one asking for no skill, one asking for more skills than a line shows, and one
 * with a title too long for its place. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Jobs/Row",
	decorators: [
		(Story) => (
			<div className="min-h-dvh bg-panel p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta;

export default meta;

/** A story of the parts. */
type Story = StoryObj<typeof meta>;

/** What the parts read of a job. */
type Job = Pick<
	ListedJob,
	| "id"
	| "status"
	| "role"
	| "seniority"
	| "employmentType"
	| "workplace"
	| "skills"
	| "publishedAt"
	| "updatedAt"
>;

/** A day, in ms: 24 × 60 × 60 × 1,000 = 86,400,000. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** When the first job went live, in ms since the epoch: 26 Oct 2026, 11:37 UTC. */
const PUBLISHED_AT = 1_793_014_620_000;

/** A skill named `name` in English, with no logo. */
function skillOf(id: string, name: string): ChosenSkill {
	return { id: asSkillId(id), name: { ar: null, en: name }, iconUrl: null };
}

/** The skills the jobs ask for: eight, more than a line or a card shows. */
const SKILLS: ChosenSkill[] = [
	skillOf("8c9d0e1f-2a3b-4c4d-8e5f-a6b7c8d9e0f1", "TypeScript"),
	skillOf("9d0e1f2a-3b4c-4d5e-9f6a-b7c8d9e0f1a2", "React"),
	skillOf("0e1f2a3b-4c5d-4e6f-8a7b-c8d9e0f1a2b3", "Node.js"),
	skillOf("1f2a3b4c-5d6e-4f7a-9b8c-d9e0f1a2b3c4", "PostgreSQL"),
	skillOf("2a3b4c5d-6e7f-4a8b-8c9d-e0f1a2b3c4d5", "Docker"),
	skillOf("3b4c5d6e-7f8a-4b9c-9d0e-f1a2b3c4d5e6", "Kubernetes"),
	skillOf("4c5d6e7f-8a9b-4c0d-8e1f-a2b3c4d5e6f7", "Redis"),
	skillOf("5d6e7f8a-9b0c-4d1e-9f2a-b3c4d5e6f7a8", "GraphQL"),
];

/** The job numbered `n`, open, senior, full-time and hybrid, asking for three skills, unless changed. */
function jobOf(n: number, changes: Partial<Job>): Job {
	return {
		id: asJobId(`6b1f0c4e-2d3a-4f5b-9c8d-7e6f5a4b${String(n).padStart(4, "0")}`),
		status: "open",
		role: "Senior Backend Engineer",
		seniority: "senior",
		employmentType: "full-time",
		workplace: "hybrid",
		skills: SKILLS.slice(0, 3),
		publishedAt: PUBLISHED_AT - n * DAY_MS,
		updatedAt: PUBLISHED_AT - n * DAY_MS,
		...changes,
	};
}

/** One job in each state the parts show. */
const JOBS: Job[] = [
	jobOf(1, {}),
	jobOf(2, {
		status: "draft",
		role: null,
		seniority: null,
		employmentType: null,
		workplace: null,
		skills: [],
		publishedAt: null,
	}),
	jobOf(3, { status: "closed", role: "Data Engineer", workplace: "on-site" }),
	jobOf(4, { role: "Engineering Manager", seniority: "lead", workplace: "remote", skills: [] }),
	jobOf(5, { role: "Senior Full Stack Engineer", skills: SKILLS }),
	jobOf(6, {
		role: "Principal Software Engineer, Payments Platform and Developer Experience, Cairo and Riyadh",
		employmentType: "contract",
		skills: SKILLS.slice(2, 7),
	}),
];

/** A job as a list's line: its status, title, basics, first skills and day. */
function Line({ job }: { job: Job }) {
	return (
		<li className={rowVariants()}>
			<JobStatus status={job.status} />
			<RowTitle role={job.role} />
			<RowBasics job={job} />
			<RowSkills skills={job.skills} />
			<RowDate at={jobDay(job)} />
		</li>
	);
}

/** A job as a card: its title, then its basics and skills under it. */
function Card({ job }: { job: Job }) {
	return (
		<li className="flex w-80 flex-col gap-2 rounded-md bg-card p-3 shadow-card">
			<Title role={job.role} />
			<Basics job={job} />
			<Skills skills={job.skills} />
		</li>
	);
}

/** The statuses a job goes through. */
const STATUSES: ListedJob["status"][] = ["draft", "open", "closed"];

/** A status as an application's rail shows its job's, in a card of properties. */
function StatusCard({ status }: { status: ListedJob["status"] }) {
	const t = useTranslations();
	return (
		<PropertyCard title={t("document.properties")}>
			<Property label={t("application.properties.status")}>
				<JobStatusValue status={status} />
			</Property>
		</PropertyCard>
	);
}

/** Every status in the rail, one card each. */
function StatusRail() {
	const t = useTranslations("application");
	return (
		<div className="w-88">
			<Properties label={t("title")}>
				{STATUSES.map((status) => (
					<StatusCard key={status} status={status} />
				))}
			</Properties>
		</div>
	);
}

/** The jobs as a list's lines, a draft's untitled and without details; skills on a wide screen. */
export const Lines: Story = {
	render: () => (
		<ListRows>
			{JOBS.map((job) => (
				<Line key={job.id} job={job} />
			))}
		</ListRows>
	),
};

/** The jobs as cards: five skills at most, then how many more. */
export const Cards: Story = {
	render: () => (
		<ul className="flex flex-wrap gap-3">
			{JOBS.map((job) => (
				<Card key={job.id} job={job} />
			))}
		</ul>
	),
};

/** Each status as a property's value: a draft, open, closed. */
export const StatusValues: Story = { render: () => <StatusRail /> };
