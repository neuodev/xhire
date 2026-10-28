/** Invites a candidate to their screening interview, a live video interview with the assistant. */
import type { Locale } from "@xhire/common";
import { Button } from "@/components/button";
import { Heading } from "@/components/heading";
import { Layout } from "@/components/layout";
import { Paragraph } from "@/components/paragraph";
import { fill, MESSAGES } from "@/messages";
import type { Template } from "@/templates";

/** Props of {@link Interview}. */
export type InterviewProps = {
	locale: Locale;
	/** The candidate's first name. */
	name: string;
	/** The job's title, e.g. Senior Backend Engineer. */
	role: string;
	/** The company hiring. */
	company: string;
	/** Where the candidate starts the interview. */
	link: string;
};

/** Says the job's interview is ready, greets the candidate, and links to it. */
export default function Interview({ locale, name, role, company, link }: InterviewProps) {
	const { subject, body, start } = MESSAGES[locale].interview;
	const text = fill(body, { name, company });
	return (
		<Layout locale={locale} preview={text} job={{ role, company }}>
			<Heading locale={locale}>{fill(subject, { role })}</Heading>
			<Paragraph>{text}</Paragraph>
			<Button href={link}>{start}</Button>
		</Layout>
	);
}

/** What `pnpm email dev` previews it with. */
Interview.PreviewProps = {
	locale: "ar",
	name: MESSAGES.ar.preview.name,
	role: "Senior Backend Engineer",
	company: "Xhire",
	link: "https://xhire.net/c/applications/01JZ8Q3K7M/interview/screening",
} satisfies InterviewProps;

/** {@link Interview} with its subject, for `renderEmail`. */
export const interview: Template<InterviewProps> = {
	subject: ({ locale, role }) => fill(MESSAGES[locale].interview.subject, { role }),
	body: (props) => <Interview {...props} />,
};
