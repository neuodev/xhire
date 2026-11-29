/** A message sent from /contact, to our support inbox; replying answers its sender. */
import type { Locale } from "@xhire/common";
import { Heading } from "@/components/heading";
import { Layout } from "@/components/layout";
import { Paragraph } from "@/components/paragraph";
import { fill, MESSAGES } from "@/messages";
import type { Template } from "@/templates";

/** Props of {@link ContactMessage}. */
export type ContactMessageProps = {
	/** The language the sender wrote from. */
	locale: Locale;
	/** Who wrote, as they typed it in the form: "Galal Mohamed". */
	name: string;
	/** Where a reply goes. */
	email: string;
	/** What they wrote, its lines as they broke them. */
	message: string;
};

/**
 * Any run of control characters (line breaks and tabs among them) or line and paragraph
 * separators: what a subject line must never hold.
 */
const BREAKS = /[\p{Cc}\p{Zl}\p{Zp}]+/gu;

/**
 * The sender's name as a subject line can hold it: each run of breaks and control characters one
 * space, so a name can't start a new line or header, then trimmed:
 *   "Galal Mohamed"                         → "Galal Mohamed"
 *   "Galal\r\nBcc: list@example.com"        → "Galal Bcc: list@example.com"
 *   "\tGalal\u0000 Mohamed\n"          → "Galal Mohamed"
 */
export function toSubjectName(name: string): string {
	return name.replace(BREAKS, " ").trim();
}

/** The subject: "Message from Galal Mohamed", the name on one line (toSubjectName). */
function subjectOf({ locale, name }: Pick<ContactMessageProps, "locale" | "name">): string {
	return fill(MESSAGES[locale].contact.message.subject, { name: toSubjectName(name) });
}

/** Who wrote, the message line by line, then where a reply goes. */
export default function ContactMessage({ locale, name, email, message }: ContactMessageProps) {
	const copy = MESSAGES[locale].contact.message;
	return (
		<Layout locale={locale} preview={message}>
			<Heading locale={locale}>{subjectOf({ locale, name })}</Heading>
			<Lines text={message} />
			<Paragraph>{fill(copy.note, { email })}</Paragraph>
		</Layout>
	);
}

/** Each line of the message as its own paragraph, as an email's HTML drops line breaks. */
function Lines({ text }: { text: string }) {
	return text.split("\n").map((line, index) => (
		// biome-ignore lint/suspicious/noArrayIndexKey: the lines never move.
		<Paragraph key={index}>{line}</Paragraph>
	));
}

/** What `pnpm email dev` previews it with. */
ContactMessage.PreviewProps = {
	locale: "en",
	name: "Galal Mohamed",
	email: "galal@xhire.net",
	message: "We're hiring 3 Backend engineers this month.\nCan we see a demo?",
} satisfies ContactMessageProps;

/** {@link ContactMessage} with its subject, for `renderEmail`. */
export const contactMessage: Template<ContactMessageProps> = {
	subject: subjectOf,
	body: (props) => <ContactMessage {...props} />,
};
