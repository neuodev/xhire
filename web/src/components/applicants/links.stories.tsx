import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Globe } from "lucide-react";
import { useTranslations } from "next-intl";

import {
	githubLink,
	LinkProperty,
	linkedinLink,
	type WorkLink,
} from "@/components/applicants/links";
import { Properties, PropertyCard } from "@/components/common/document";

/**
 * Where an applicant's work is, as links in their page's rail, each opening in a new tab: GitHub
 * and LinkedIn by their marks, a portfolio by a globe; and a handle too long for the rail, cut
 * with an ellipsis. Languages and themes come from the toolbar; a handle reads left to right in
 * either language.
 */
const meta = {
	title: "Applicants/Links",
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="w-88">
				<Story />
			</div>
		),
	],
} satisfies Meta;

export default meta;

/** A story of the links. */
type Story = StoryObj<typeof meta>;

/** The applicant's portfolio, as their page shows it, its label in the page's language. */
function portfolioLink(label: string): WorkLink {
	return { label, href: "https://galal.dev/", text: "galal.dev", icon: Globe };
}

/** The links in their card, as the rail holds them. */
function Rail({ links }: { links: readonly WorkLink[] }) {
	const t = useTranslations("applicants.fields");
	return (
		<Properties label={t("label")}>
			<PropertyCard>
				{links.map((link) => (
					<LinkProperty key={link.label} link={link} />
				))}
			</PropertyCard>
		</Properties>
	);
}

/** Every link the applicant gave: GitHub, LinkedIn and their portfolio. */
function AllLinks() {
	const t = useTranslations("applicants.fields");
	return (
		<Rail
			links={[
				githubLink("galal-ahmed"),
				linkedinLink("galal-ahmed"),
				portfolioLink(t("portfolio")),
			]}
		/>
	);
}

/** GitHub, LinkedIn and a portfolio. */
export const All: Story = { render: () => <AllLinks /> };

/** GitHub alone, by its mark. */
export const GitHub: Story = { render: () => <Rail links={[githubLink("galal-ahmed")]} /> };

/** LinkedIn alone, its mark greyed as the other icons are. */
export const LinkedIn: Story = { render: () => <Rail links={[linkedinLink("omar-khaled")]} /> };

/** A handle too long for the rail: cut with an ellipsis, whole in its title. */
export const LongHandle: Story = {
	render: () => (
		<Rail
			links={[
				githubLink("galal-ahmed-abdelrahman-mohamed-elsayed"),
				linkedinLink("galal-ahmed-abdelrahman-mohamed-elsayed-abdelmoneim"),
			]}
		/>
	),
};
