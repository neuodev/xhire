import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { asApplicationId, asCvId, asJobId, asLocationId, asSkillId, asUserId } from "@xhire/common";
import type { ChosenSkill, ViewedApplicant } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";

import type { CvFile } from "@/components/applicants/cv";
import { displayName, type Person } from "@/components/applicants/person";
import { ApplicantProperties, ApplicantTitle } from "@/components/applicants/profile";
import { Document } from "@/components/common/document";

/**
 * An applicant's page, its title and rail: everything they gave (contacts, CV, GitHub, LinkedIn,
 * a portfolio, skills); as little as they could (no experience, phone, links or skills, one
 * salary); a deleted account, with no photo, name or email; where they stand at each stage; and
 * a long name, address, email and list of skills. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Applicants/Profile",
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

/** A story of the page. */
type Story = StoryObj<typeof meta>;

/** When they applied, in ms since the epoch: 20 Oct 2026, 09:00 UTC. */
const APPLIED_AT = Date.UTC(2026, 9, 20, 9);

/** A day, in ms: 24 × 60 × 60 × 1,000 = 86,400,000. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** The CV they sent, opened in place from the rail. */
const CV: CvFile = { src: "/cv.pdf", name: "cv-galal-ahmed-2026.pdf" };

/** A photo standing for a candidate's: their initials on a disc of `color`, as an SVG. */
function photoOf(initials: string, color: string): string {
	return `data:image/svg+xml,${encodeURIComponent(
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${color}"/><text x="32" y="41" font-family="sans-serif" font-size="26" font-weight="600" fill="#fff" text-anchor="middle">${initials}</text></svg>`,
	)}`;
}

/** The applicant, as their account holds them. */
const GALAL: Person = {
	name: "Galal Ahmed",
	email: "galal@example.com",
	imageUrl: photoOf("GA", "#5e6ad2"),
};

/** A skill, by its name and the logo shown beside it. */
function skillOf(n: number, name: string, iconUrl: string | null): ChosenSkill {
	return {
		id: asSkillId(`7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b${String(n).padStart(4, "0")}`),
		name: { ar: null, en: name },
		iconUrl,
	};
}

/** Their skills, the strongest first. */
const SKILLS: ChosenSkill[] = [
	skillOf(1, "Next.js", null),
	skillOf(2, "PostgreSQL", null),
	skillOf(3, "Docker", null),
];

/** A long list of skills, wrapping over several lines. */
const MANY_SKILLS: ChosenSkill[] = [
	"Go",
	"TypeScript",
	"Node.js",
	"PostgreSQL",
	"Redis",
	"Kafka",
	"Kubernetes",
	"Terraform",
	"AWS",
	"gRPC",
	"GraphQL",
	"Distributed systems",
].map((name, index) => skillOf(index + 1, name, null));

/** An applicant with everything given, in Nasr City, Cairo, at the assessment, unless changed. */
function applicantOf(changes: Partial<ViewedApplicant>): ViewedApplicant {
	return {
		id: asApplicationId("0b7c1e2a-3d4f-4a5b-8c6d-9e0f1a2b0001"),
		jobId: asJobId("6b1f0c4e-2d3a-4f5b-9c8d-7e6f5a4b3c2d"),
		userId: asUserId("5d2a9c41-6e3b-4f8a-b1c7-9e0f2d4a6b8c"),
		salaryMin: 20_000,
		salaryMax: 30_000,
		createdAt: APPLIED_AT,
		location: {
			id: asLocationId("4e5f6a7b-8c9d-4e0f-a1b2-c3d4e5f6a7b8"),
			name: { ar: null, en: "Nasr City" },
			parent: { name: { ar: null, en: "Cairo" } },
		},
		experienceYears: 6,
		phone: "+201552832217",
		github: "galal-ahmed",
		linkedin: "galal-ahmed",
		portfolio: "https://www.galal.dev/",
		skills: SKILLS,
		cvId: asCvId("9c8d7e6f-5a4b-4c3d-8e2f-1a0b9c8d7e6f"),
		cvName: CV.name,
		progress: { stage: "assessment", state: "evaluated", since: APPLIED_AT + 3 * DAY_MS },
		states: {
			analysis: "analyzed",
			screening: "completed",
			assessment: "evaluated",
			technical: null,
		},
		...changes,
	};
}

/** The page's title and rail for an applicant, as their page lays them out. */
function Page({
	applicant,
	person,
	cv = CV,
}: {
	applicant: ViewedApplicant;
	person: Person | null;
	cv?: CvFile;
}) {
	const t = useTranslations("applicants");
	const name = displayName(person, t("unnamed"));
	return (
		<Document properties={<ApplicantProperties applicant={applicant} person={person} cv={cv} />}>
			<ApplicantTitle person={person} name={name} />
		</Document>
	);
}

/** Everything the applicant gave: contacts, CV, GitHub, LinkedIn, a portfolio and skills. */
export const Complete: Story = {
	render: () => <Page applicant={applicantOf({})} person={GALAL} />,
};

/**
 * As little as they could give: no years of experience, phone, links or skills, and one salary
 * rather than a range. Their cards with nothing left are left out.
 */
export const Sparse: Story = {
	render: () => (
		<Page
			applicant={applicantOf({
				experienceYears: null,
				salaryMin: 25_000,
				salaryMax: 25_000,
				phone: null,
				github: null,
				linkedin: null,
				portfolio: null,
				skills: [],
				progress: { stage: "analysis", state: "reading", since: APPLIED_AT },
				states: { analysis: "reading", screening: null, assessment: null, technical: null },
			})}
			person={{
				name: "Omar Khaled",
				email: "omar@example.com",
				imageUrl: photoOf("OK", "#26b5ce"),
			}}
		/>
	),
};

/** A deleted account: no photo, name or email. */
export const Deleted: Story = { render: () => <Page applicant={applicantOf({})} person={null} /> };

/** An applicant who gave no name yet: their email in its place. */
export const EmailOnly: Story = {
	render: () => (
		<Page
			applicant={applicantOf({})}
			person={{ name: null, email: "omar.khaled@example.com", imageUrl: photoOf("OK", "#4cb782") }}
		/>
	),
};

/** At the screening interview, invited and not started. */
export const Screening: Story = {
	render: () => (
		<Page
			applicant={applicantOf({
				progress: { stage: "screening", state: "invited", since: APPLIED_AT + DAY_MS },
				states: { analysis: "analyzed", screening: "invited", assessment: null, technical: null },
			})}
			person={GALAL}
		/>
	),
};

/** At the technical interview, which they let expire. */
export const Technical: Story = {
	render: () => (
		<Page
			applicant={applicantOf({
				progress: { stage: "technical", state: "expired", since: APPLIED_AT + 9 * DAY_MS },
				states: {
					analysis: "analyzed",
					screening: "completed",
					assessment: "evaluated",
					technical: "expired",
				},
			})}
			person={GALAL}
		/>
	),
};

/** Flagged at analysis, for an empty account. */
export const Flagged: Story = {
	render: () => (
		<Page
			applicant={applicantOf({
				progress: { stage: "analysis", state: "flagged", since: APPLIED_AT },
				states: { analysis: "flagged", screening: null, assessment: null, technical: null },
			})}
			person={GALAL}
		/>
	),
};

/** A long name, address, email, CV name and handles, and a long list of skills. */
export const LongContent: Story = {
	render: () => (
		<Page
			applicant={applicantOf({
				location: {
					id: asLocationId("5f6a7b8c-9d0e-4f1a-b2c3-d4e5f6a7b8c9"),
					name: { ar: null, en: "Sheikh Zayed City, Sixth of October" },
					parent: { name: { ar: null, en: "Giza" } },
				},
				experienceYears: 14,
				salaryMin: 120_000,
				salaryMax: 180_000,
				github: "galal-ahmed-abdelrahman-mohamed-elsayed",
				linkedin: "galal-ahmed-abdelrahman-mohamed-elsayed-abdelmoneim",
				portfolio: "https://www.galal-ahmed-abdelrahman.engineering/portfolio/",
				skills: MANY_SKILLS,
			})}
			person={{
				name: "Galal Ahmed Abdelrahman Mohamed Elsayed Abdelmoneim Elshafei",
				email: "galal.ahmed.abdelrahman.elsayed@example-company.com",
				imageUrl: photoOf("GA", "#f2994a"),
			}}
			cv={{ src: "/cv.pdf", name: "cv-galal-ahmed-abdelrahman-mohamed-elsayed-2026-final.pdf" }}
		/>
	),
};
