/**
 * Invites a candidate to an interview, screening or technical: a live video interview with the
 * assistant, whose copy says what that one covers.
 */
import type { InterviewKind, Locale } from "@xhire/common";
import { Button } from "@/components/button";
import { Heading } from "@/components/heading";
import { Layout } from "@/components/layout";
import { Paragraph } from "@/components/paragraph";
import { fill, MESSAGES } from "@/messages";
import type { Template } from "@/templates";

/** Props of {@link InterviewInvitation}. */
export type InterviewInvitationProps = {
	/** The candidate's language. */
	locale: Locale;
	/** The candidate's first name. */
	name: string;
	/** The job's title, e.g. Senior Backend Engineer. */
	role: string;
	/** The company hiring. */
	company: string;
	/** The interview they are invited to. */
	kind: InterviewKind;
	/** Where the candidate starts the interview. */
	link: string;
};

/** Says the job's interview is ready, greets the candidate, and links to it. */
export default function InterviewInvitation({
	locale,
	name,
	role,
	company,
	kind,
	link,
}: InterviewInvitationProps) {
	const copy = MESSAGES[locale][kind].invitation;
	const text = fill(copy.body, { name, company });
	return (
		<Layout locale={locale} preview={text} job={{ role, company }}>
			<Heading locale={locale}>{fill(copy.subject, { role })}</Heading>
			<Paragraph>{text}</Paragraph>
			<Button href={link}>{copy.action}</Button>
		</Layout>
	);
}

/** What `pnpm email dev` previews it with. */
InterviewInvitation.PreviewProps = {
	locale: "ar",
	name: MESSAGES.ar.preview.name,
	role: "Senior Backend Engineer",
	company: "Xhire",
	kind: "screening",
	link: "https://xhire.net/c/applications/01JZ8Q3K7M/interview/screening",
} satisfies InterviewInvitationProps;

/** {@link InterviewInvitation} with its subject, for `renderEmail`. */
export const interviewInvitation: Template<InterviewInvitationProps> = {
	subject: ({ locale, kind, role }) => fill(MESSAGES[locale][kind].invitation.subject, { role }),
	body: (props) => <InterviewInvitation {...props} />,
};
