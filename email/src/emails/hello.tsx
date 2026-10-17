/** A placeholder proving the setup renders, previews and sends, until the first real email. */
import type { Locale, Localized } from "@xhire/common";
import { Heading } from "@/components/heading";
import { Layout } from "@/components/layout";
import { Paragraph } from "@/components/paragraph";
import type { Template } from "@/render";

/** The email's copy in each language. */
const COPY: Localized<{ subject: string; greeting: (name: string) => string; body: string }> = {
	ar: {
		subject: "رسالة تجريبية من إكس هاير",
		greeting: (name) => `أهلًا ${name}`,
		body: "هذه رسالة تجريبية من إكس هاير. لو وصلتك، فكل شيء يعمل كما يجب.",
	},
	en: {
		subject: "A test email from Xhire",
		greeting: (name) => `Hi ${name}`,
		body: "This is a test email from Xhire. If it reached you, everything works.",
	},
};

/** Props of {@link Hello}. */
export type HelloProps = {
	locale: Locale;
	/** The reader's first name. */
	name: string;
};

/** Greets the reader by name. */
export default function Hello({ locale, name }: HelloProps) {
	const { greeting, body } = COPY[locale];
	return (
		<Layout locale={locale} preview={body}>
			<Heading locale={locale}>{greeting(name)}</Heading>
			<Paragraph>{body}</Paragraph>
		</Layout>
	);
}

/** What `pnpm email dev` previews it with. */
Hello.PreviewProps = { locale: "ar", name: "سارة" } satisfies HelloProps;

/** {@link Hello} with its subject, for `renderEmail`. */
export const hello: Template<HelloProps> = {
	subject: ({ locale }) => COPY[locale].subject,
	Body: Hello,
};
