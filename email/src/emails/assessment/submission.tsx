/** Confirms to a candidate that their assessment is submitted. */
import type { Locale } from "@xhire/common";
import { Button } from "@/components/button";
import { Heading } from "@/components/heading";
import { Layout } from "@/components/layout";
import { Paragraph } from "@/components/paragraph";
import { fill, MESSAGES } from "@/messages";
import type { Template } from "@/templates";

/** Props of {@link Submission}. */
export type SubmissionProps = {
	locale: Locale;
	/** The candidate's first name. */
	name: string;
	/** The job's title, e.g. Senior Backend Engineer. */
	role: string;
	/** The company hiring. */
	company: string;
	/** Where the candidate reads the assessment and the repository they submitted. */
	link: string;
};

/** Says the job's assessment was received and is with the company, and links to it. */
export default function Submission({ locale, name, role, company, link }: SubmissionProps) {
	const { subject, body, view } = MESSAGES[locale].assessment.submission;
	const text = fill(body, { name, company });
	return (
		<Layout locale={locale} preview={text} job={{ role, company }}>
			<Heading locale={locale}>{fill(subject, { role })}</Heading>
			<Paragraph>{text}</Paragraph>
			<Button href={link}>{view}</Button>
		</Layout>
	);
}

/** What `pnpm email dev` previews it with. */
Submission.PreviewProps = {
	locale: "ar",
	name: MESSAGES.ar.preview.name,
	role: "Senior Backend Engineer",
	company: "Xhire",
	link: "https://xhire.net/c/applications/01JZ8Q3K7M/assessment",
} satisfies SubmissionProps;

/** {@link Submission} with its subject, for `renderEmail`. */
export const submission: Template<SubmissionProps> = {
	subject: ({ locale, role }) => fill(MESSAGES[locale].assessment.submission.subject, { role }),
	body: (props) => <Submission {...props} />,
};
