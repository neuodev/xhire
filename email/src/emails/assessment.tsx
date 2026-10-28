/** Congratulates a candidate on the screening interview and invites them to the assessment. */
import type { Locale } from "@xhire/common";
import { Button } from "@/components/button";
import { Heading } from "@/components/heading";
import { Layout } from "@/components/layout";
import { Paragraph } from "@/components/paragraph";
import { fill, MESSAGES } from "@/messages";
import type { Template } from "@/templates";

/** Props of {@link Assessment}. */
export type AssessmentProps = {
	locale: Locale;
	/** The candidate's first name. */
	name: string;
	/** The job's title, e.g. Senior Backend Engineer. */
	role: string;
	/** The company hiring. */
	company: string;
	/** Where the candidate reads the assessment and submits it. */
	link: string;
};

/**
 * Congratulates the candidate by name, as its greeting, says they passed the screening interview,
 * then that the assessment is the next step, ready, and links to it.
 */
export default function Assessment({ locale, name, role, company, link }: AssessmentProps) {
	const { heading, body, open } = MESSAGES[locale].assessment;
	const text = fill(body, { role, company });
	return (
		<Layout locale={locale} preview={text} job={{ role, company }}>
			<Heading locale={locale}>{fill(heading, { name })}</Heading>
			<Paragraph>{text}</Paragraph>
			<Button href={link}>{open}</Button>
		</Layout>
	);
}

/** What `pnpm email dev` previews it with. */
Assessment.PreviewProps = {
	locale: "ar",
	name: MESSAGES.ar.preview.name,
	role: "Senior Backend Engineer",
	company: "Xhire",
	link: "https://xhire.net/c/applications/01JZ8Q3K7M/assessment",
} satisfies AssessmentProps;

/** {@link Assessment} with its subject, for `renderEmail`. */
export const assessment: Template<AssessmentProps> = {
	subject: ({ locale, role }) => fill(MESSAGES[locale].assessment.subject, { role }),
	body: (props) => <Assessment {...props} />,
};
