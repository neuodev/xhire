/** Invites a candidate to their screening interview, a live video interview with the assistant. */
import type { Locale } from "@xhire/common";
import { Button } from "@/components/button";
import { Heading } from "@/components/heading";
import { Layout } from "@/components/layout";
import { Paragraph } from "@/components/paragraph";
import { fill, MESSAGES } from "@/messages";
import type { Template } from "@/templates";

/** Props of {@link ScreeningInvitation}. */
export type ScreeningInvitationProps = {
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
export default function ScreeningInvitation({
	locale,
	name,
	role,
	company,
	link,
}: ScreeningInvitationProps) {
	const { subject, body, start } = MESSAGES[locale].screening;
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
ScreeningInvitation.PreviewProps = {
	locale: "ar",
	name: MESSAGES.ar.preview.name,
	role: "Senior Backend Engineer",
	company: "Xhire",
	link: "https://xhire.net/c/applications/01JZ8Q3K7M/interview/screening",
} satisfies ScreeningInvitationProps;

/** {@link ScreeningInvitation} with its subject, for `renderEmail`. */
export const screeningInvitation: Template<ScreeningInvitationProps> = {
	subject: ({ locale, role }) => fill(MESSAGES[locale].screening.subject, { role }),
	body: (props) => <ScreeningInvitation {...props} />,
};
