/**
 * Invites someone to join a company's team on Xhire. Its button opens sign-up; once signed in with
 * this email, the invitation is waiting for them.
 */
import { INVITATION_LIFETIME_MS, type Locale, msOf } from "@xhire/common";
import { Button } from "@/components/button";
import { Heading } from "@/components/heading";
import { Layout } from "@/components/layout";
import { Paragraph } from "@/components/paragraph";
import { fill, format, MESSAGES } from "@/messages";
import type { Template } from "@/templates";

/** How long the invitation works, in days, as the email states it: 604,800,000 ms / 86,400,000 = 7. */
const DAYS = INVITATION_LIFETIME_MS / msOf("1d");

/** Props of {@link CompanyInvitation}. */
export type CompanyInvitationProps = {
	/** The inviter's language. */
	locale: Locale;
	/** The admin who sent it: "Galal Mohamed". */
	inviter: string;
	/** The company they are invited to: "Xhire". */
	company: string;
	/** The invitee's email, the only account that can accept it. */
	email: string;
	/** Sign-up, where they start. */
	link: string;
};

/** Says who invited them where, with which email to join and by when, then links to sign-up. */
export default function CompanyInvitation({
	locale,
	inviter,
	company,
	email,
	link,
}: CompanyInvitationProps) {
	const copy = MESSAGES[locale].company.invitation;
	const subject = fill(copy.subject, { inviter, company });
	return (
		<Layout locale={locale} preview={subject}>
			<Heading locale={locale}>{subject}</Heading>
			<Paragraph>{format(locale, copy.note, { days: DAYS, email })}</Paragraph>
			<Button href={link}>{fill(copy.action, { company })}</Button>
		</Layout>
	);
}

/** What `pnpm email dev` previews it with. */
CompanyInvitation.PreviewProps = {
	locale: "ar",
	inviter: "Galal Mohamed",
	company: "Xhire",
	email: "omar@xhire.net",
	link: "https://xhire.net/sign-up",
} satisfies CompanyInvitationProps;

/** {@link CompanyInvitation} with its subject, for `renderEmail`. */
export const companyInvitation: Template<CompanyInvitationProps> = {
	subject: ({ locale, inviter, company }) =>
		fill(MESSAGES[locale].company.invitation.subject, { inviter, company }),
	body: (props) => <CompanyInvitation {...props} />,
};
