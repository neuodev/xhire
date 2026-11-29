/** The body every one-time code email shares, its copy picked by what the code is for. */
import { CODE_LIFETIME_MS, type EmailCodePurpose, type Locale, msOf } from "@xhire/common";
import { Text } from "react-email";
import { Heading } from "@/components/heading";
import { Layout } from "@/components/layout";
import { Paragraph } from "@/components/paragraph";
import { format, MESSAGES } from "@/messages";
import type { Template } from "@/templates";

/** How long a code works, in minutes, as the email states it: 600,000 ms / 60,000 = 10. */
const MINUTES = CODE_LIFETIME_MS / msOf("1m");

/** Props of each code email. */
export type CodeProps = {
	/** The language of the user it is sent to. */
	locale: Locale;
	/** Six digits: "048213". */
	code: string;
};

/** What `pnpm email dev` previews each code email with. */
export const CODE_PREVIEW = { locale: "ar", code: "048213" } satisfies CodeProps;

/** Says what the code is for, then the code, then when it expires. */
export function CodeEmail({
	purpose,
	locale,
	code,
}: CodeProps & {
	/** What the code proves, which picks the subject and the line before the code. */
	purpose: EmailCodePurpose;
}) {
	const copy = MESSAGES[locale].auth.code;
	const { subject, body } = copy[purpose];
	return (
		<Layout locale={locale} preview={body}>
			<Heading locale={locale}>{subject}</Heading>
			<Paragraph>{body}</Paragraph>
			<Digits code={code} />
			<Paragraph>{format(locale, copy.expiry, { minutes: MINUTES })}</Paragraph>
		</Layout>
	);
}

/** The subject of the code email for `purpose`, for its template. */
export function codeSubject(purpose: EmailCodePurpose): Template<CodeProps>["subject"] {
	return ({ locale }) => MESSAGES[locale].auth.code[purpose].subject;
}

/**
 * The code, large and in monospace, in two groups of three: "048 213". The gap is padding, not a
 * space, so a double-click selects all six digits as one word. It lines up with the text, on the
 * right in Arabic, while its run stays left to right, so the groups never swap.
 */
function Digits({
	code,
}: {
	/** Six digits: "048213". */
	code: string;
}) {
	/** Where the groups split: 6 digits → after the 3rd, "048" and "213". */
	const half = code.length / 2;
	return (
		<Text className="my-6 font-mono text-heading-lg text-ink">
			<span dir="ltr" className="inline-block">
				<span>{code.slice(0, half)}</span>
				<span className="pl-3">{code.slice(half)}</span>
			</span>
		</Text>
	);
}
