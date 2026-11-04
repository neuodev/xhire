/**
 * Reminds a candidate of an interview, screening or technical: to start it, or to continue one that
 * stopped before it finished. The second says nothing of why it stopped, as we cannot always tell whose
 * fault it was.
 */
import type { InterviewKind, Locale } from "@xhire/common";
import { Button } from "@/components/button";
import { Heading } from "@/components/heading";
import { Layout } from "@/components/layout";
import { Paragraph } from "@/components/paragraph";
import { fill, MESSAGES } from "@/messages";
import type { Template } from "@/templates";

/** What the candidate is reminded to do: start the interview, or continue it. */
export type InterviewReminderType = "start" | "resume";

/** Props of {@link InterviewReminder}. */
export type InterviewReminderProps = {
	/** The candidate's language. */
	locale: Locale;
	/** The candidate's first name. */
	name: string;
	/** The job's title, e.g. Senior Backend Engineer. */
	role: string;
	/** The company hiring. */
	company: string;
	/** The interview it is about. */
	kind: InterviewKind;
	/** What they are reminded to do. */
	type: InterviewReminderType;
	/** Where the candidate holds the interview. */
	link: string;
};

/**
 * The copy for this reminder in `locale`:
 *
 *   ar, screening, resume → the Arabic reminder to continue the screening interview
 */
function copyOf({ locale, kind, type }: Pick<InterviewReminderProps, "locale" | "kind" | "type">) {
	return MESSAGES[locale][kind].reminder[type];
}

/** Says what the interview still needs, greets the candidate, and links to it. */
export default function InterviewReminder({
	locale,
	name,
	role,
	company,
	kind,
	type,
	link,
}: InterviewReminderProps) {
	const copy = copyOf({ locale, kind, type });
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
InterviewReminder.PreviewProps = {
	locale: "ar",
	name: MESSAGES.ar.preview.name,
	role: "Senior Backend Engineer",
	company: "Xhire",
	kind: "screening",
	type: "resume",
	link: "https://xhire.net/c/applications/01JZ8Q3K7M/interview/screening",
} satisfies InterviewReminderProps;

/** {@link InterviewReminder} with its subject, for `renderEmail`. */
export const interviewReminder: Template<InterviewReminderProps> = {
	subject: (props) => fill(copyOf(props).subject, { role: props.role }),
	body: (props) => <InterviewReminder {...props} />,
};
