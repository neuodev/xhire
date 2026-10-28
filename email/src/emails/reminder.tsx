/** Reminds a candidate of their assessment: to open it, or to submit it once opened. */
import type { Locale } from "@xhire/common";
import { Button } from "@/components/button";
import { Heading } from "@/components/heading";
import { Layout } from "@/components/layout";
import { Paragraph } from "@/components/paragraph";
import { fill, MESSAGES } from "@/messages";
import type { Template } from "@/templates";

/** What the candidate is reminded to do: open the assessment, or submit it. */
export type ReminderLine = "start" | "submit";

/** Props of {@link Reminder}. */
export type ReminderProps = {
	locale: Locale;
	/** The candidate's first name. */
	name: string;
	/** The job's title, e.g. Senior Backend Engineer. */
	role: string;
	/** The company hiring. */
	company: string;
	line: ReminderLine;
	/** Where the candidate reads the assessment and submits it. */
	link: string;
};

/** The line's copy in `locale`. */
function copyOf(locale: Locale, line: ReminderLine) {
	const { startReminder, submitReminder } = MESSAGES[locale];
	return { start: startReminder, submit: submitReminder }[line];
}

/** Says what the job's assessment still needs, greets the candidate, and links to it. */
export default function Reminder({ locale, name, role, company, line, link }: ReminderProps) {
	const { subject, body, action } = copyOf(locale, line);
	const text = fill(body, { name, company });
	return (
		<Layout locale={locale} preview={text} job={{ role, company }}>
			<Heading locale={locale}>{fill(subject, { role })}</Heading>
			<Paragraph>{text}</Paragraph>
			<Button href={link}>{action}</Button>
		</Layout>
	);
}

/** What `pnpm email dev` previews it with. */
Reminder.PreviewProps = {
	locale: "ar",
	name: MESSAGES.ar.preview.name,
	role: "Senior Backend Engineer",
	company: "Xhire",
	line: "start",
	link: "https://xhire.net/c/applications/01JZ8Q3K7M/assessment",
} satisfies ReminderProps;

/** {@link Reminder} with its subject, for `renderEmail`. */
export const reminder: Template<ReminderProps> = {
	subject: ({ locale, role, line }) => fill(copyOf(locale, line).subject, { role }),
	body: (props) => <Reminder {...props} />,
};
