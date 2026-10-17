/** Invites a candidate to their voice interview with the assistant. */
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
	/** Where the candidate starts the interview. */
	link: string;
};

/** Greets the candidate and links to their interview. */
export default function Interview({ locale, name, link }: InterviewProps) {
	const { greeting, body, start } = MESSAGES[locale].interview;
	return (
		<Layout locale={locale} preview={body}>
			<Heading locale={locale}>{fill(greeting, { name })}</Heading>
			<Paragraph>{body}</Paragraph>
			<Button href={link}>{start}</Button>
		</Layout>
	);
}

/** What `pnpm email dev` previews it with. */
Interview.PreviewProps = {
	locale: "ar",
	name: MESSAGES.ar.preview.name,
	link: "https://xhire.net/c/applications/01JZ8Q3K7M/interview",
} satisfies InterviewProps;

/** {@link Interview} with its subject, for `renderEmail`. */
export const interview: Template<InterviewProps> = {
	subject: ({ locale }) => MESSAGES[locale].interview.subject,
	body: (props) => <Interview {...props} />,
};
