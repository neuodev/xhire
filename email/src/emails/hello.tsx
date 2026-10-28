/** A placeholder proving the setup renders, previews and sends, until the first real email. */
import type { Locale } from "@xhire/common";
import { Heading } from "@/components/heading";
import { Layout } from "@/components/layout";
import { Paragraph } from "@/components/paragraph";
import { fill, MESSAGES } from "@/messages";
import type { Template } from "@/templates";

/** Props of {@link Hello}. */
export type HelloProps = {
	locale: Locale;
	/** The reader's first name. */
	name: string;
};

/** Says it is a test, and greets the reader by name. */
export default function Hello({ locale, name }: HelloProps) {
	const { subject, body } = MESSAGES[locale].hello;
	const text = fill(body, { name });
	return (
		<Layout locale={locale} preview={text}>
			<Heading locale={locale}>{subject}</Heading>
			<Paragraph>{text}</Paragraph>
		</Layout>
	);
}

/** What `pnpm email dev` previews it with. */
Hello.PreviewProps = { locale: "ar", name: MESSAGES.ar.preview.name } satisfies HelloProps;

/** {@link Hello} with its subject, for `renderEmail`. */
export const hello: Template<HelloProps> = {
	subject: ({ locale }) => MESSAGES[locale].hello.subject,
	body: (props) => <Hello {...props} />,
};
