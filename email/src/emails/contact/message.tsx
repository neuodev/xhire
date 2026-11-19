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
	name: string;
	/** Where a reply goes. */
	email: string;
	message: string;
};

/** Who wrote, the message line by line, then where a reply goes. */
export default function ContactMessage({ locale, name, email, message }: ContactMessageProps) {
	const copy = MESSAGES[locale].contact.message;
	const subject = fill(copy.subject, { name });
	return (
		<Layout locale={locale} preview={message}>
			<Heading locale={locale}>{subject}</Heading>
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
	subject: ({ locale, name }) => fill(MESSAGES[locale].contact.message.subject, { name }),
	body: (props) => <ContactMessage {...props} />,
};
