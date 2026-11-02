/**
 * Invites a candidate to their technical interview: a live video interview with the assistant, going
 * through the code they submitted, then a problem to solve.
 */
import type { Locale } from "@xhire/common";
import { Button } from "@/components/button";
import { Heading } from "@/components/heading";
import { Layout } from "@/components/layout";
import { Paragraph } from "@/components/paragraph";
import { fill, MESSAGES } from "@/messages";
import type { Template } from "@/templates";

/** Props of {@link TechnicalInvitation}. */
export type TechnicalInvitationProps = {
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

/** Says the job's technical interview is ready, what it covers, and links to it. */
export default function TechnicalInvitation({
	locale,
	name,
	role,
	company,
	link,
}: TechnicalInvitationProps) {
	const { subject, body, start } = MESSAGES[locale].technical;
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
TechnicalInvitation.PreviewProps = {
	locale: "ar",
	name: MESSAGES.ar.preview.name,
	role: "Senior Backend Engineer",
	company: "Xhire",
	link: "https://xhire.net/c/applications/01JZ8Q3K7M/interview/technical",
} satisfies TechnicalInvitationProps;

/** {@link TechnicalInvitation} with its subject, for `renderEmail`. */
export const technicalInvitation: Template<TechnicalInvitationProps> = {
	subject: ({ locale, role }) => fill(MESSAGES[locale].technical.subject, { role }),
	body: (props) => <TechnicalInvitation {...props} />,
};
