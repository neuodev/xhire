import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { asApplicationId, asJobId, asLocationId, asUserId } from "@xhire/common";
import { APPLICANT_STATES, type ApplicantState } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";

import type { Display } from "@/components/applicants/display";
import type { ApplicantRow } from "@/components/applicants/list";
import type { Person } from "@/components/applicants/person";
import { Name, StateMark, useDetails } from "@/components/applicants/properties";

/**
 * What a job's applicants' lines and cards show of an applicant: the mark of each state they can
 * be in, one who stopped saying why on hover; their name, their email until they give one, "No
 * name" for a deleted account, and a long one cut; then where they live and their years, each
 * while shown. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Applicants/Properties",
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="bg-panel p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta;

export default meta;

/** A story of the properties. */
type Story = StoryObj<typeof meta>;

/** A state's mark beside its word. */
function State({ state }: { state: ApplicantState }) {
	const t = useTranslations("applicants.states");
	return (
		<li className="flex items-center gap-2 text-body-sm text-body">
			<StateMark state={state} />
			{t(state)}
		</li>
	);
}

/** Every state an applicant can be in, as they run; hover a stopped one for why. */
export const States: Story = {
	render: () => (
		<ul className="flex flex-col gap-2">
			{APPLICANT_STATES.map((state) => (
				<State key={state} state={state} />
			))}
		</ul>
	),
};

/** A photo, not shown here: Name draws only the name. */
const NO_IMAGE = "";

/** Who the names stand for: named, with only their email, a long name, and a deleted account. */
const PEOPLE: { id: string; person: Person | null }[] = [
	{ id: "named", person: { name: "Galal Ahmed", email: "galal@example.com", imageUrl: NO_IMAGE } },
	{ id: "email", person: { name: null, email: "omar.khaled@example.com", imageUrl: NO_IMAGE } },
	{
		id: "long",
		person: {
			name: "Abdelrahman Mohamed Abdelaziz Elsayed Abdelmoneim Elshafei",
			email: null,
			imageUrl: NO_IMAGE,
		},
	},
	{ id: "deleted", person: null },
];

/** Each name, in a line's room: a name, an email, a long name cut, and "No name" in grey. */
export const Names: Story = {
	render: () => (
		<ul className="flex w-64 flex-col gap-2">
			{PEOPLE.map((each) => (
				<li key={each.id} className="flex">
					<Name person={each.person} className="text-body-md" />
				</li>
			))}
		</ul>
	),
};

/** An applicant in Nasr City, Cairo, with 6 years of experience, unless changed. */
function rowOf(changes: Partial<ApplicantRow>): ApplicantRow {
	return {
		id: asApplicationId("0b7c1e2a-3d4f-4a5b-8c6d-9e0f1a2b3c4d"),
		jobId: asJobId("6b1f0c4e-2d3a-4f5b-9c8d-7e6f5a4b3c2d"),
		userId: asUserId("5d2a9c41-6e3b-4f8a-b1c7-9e0f2d4a6b8c"),
		salaryMin: 20_000,
		salaryMax: 30_000,
		createdAt: 1_793_014_620_000,
		location: {
			id: asLocationId("4e5f6a7b-8c9d-4e0f-a1b2-c3d4e5f6a7b8"),
			name: { ar: null, en: "Nasr City" },
			parent: { name: { ar: null, en: "Cairo" } },
		},
		experienceYears: 6,
		progress: { stage: "analysis", state: "analyzed", since: 1_793_014_680_000 },
		person: { name: "Galal Ahmed", email: "galal@example.com", imageUrl: NO_IMAGE },
		...changes,
	};
}

/** A line's details from `row`, with `properties` shown, and what is shown named before them. */
function Details({ row, properties }: { row: ApplicantRow; properties: Display["properties"] }) {
	const t = useTranslations("applicants.fields");
	const details = useDetails(row, properties);
	return (
		<li className="flex gap-3 text-body-sm">
			<span className="w-48 shrink-0 text-mute">
				{properties.map((property) => t(property)).join(" · ")}
			</span>
			<DetailsText text={details} />
		</li>
	);
}

/** The details as the line says them; a dash for none, as the line then shows nothing. */
function DetailsText({ text }: { text: string | null }) {
	if (text === null) return <span className="text-faint">—</span>;
	return <span className="text-ink">{text}</span>;
}

/** Where they live and their years, each while shown, with and without years given. */
export const PlaceAndYears: Story = {
	render: () => (
		<ul className="flex flex-col gap-2">
			<Details row={rowOf({})} properties={["location", "experience"]} />
			<Details row={rowOf({ experienceYears: 1 })} properties={["location", "experience"]} />
			<Details row={rowOf({ experienceYears: null })} properties={["location", "experience"]} />
			<Details row={rowOf({})} properties={["experience"]} />
			<Details row={rowOf({})} properties={["location"]} />
			<Details row={rowOf({})} properties={[]} />
		</ul>
	),
};
