/** Every template, and the union of the emails they render. A new template is added here. */
import type { ReactElement } from "react";
import { type AssessmentProps, assessment } from "@/emails/assessment";
import { type InterviewProps, interview } from "@/emails/interview";
import { type ReminderProps, reminder } from "@/emails/reminder";
import { type SubmissionProps, submission } from "@/emails/submission";

/**
 * A template's subject and body. `body` builds its own element, e.g.
 * `(props) => <Assessment {...props} />`, since JSX rejects `renderEmail`'s generic props.
 */
export type Template<Props> = {
	subject: (props: Props) => string;
	body: (props: Props) => ReactElement;
};

/** Each template's props, by name. */
export type Templates = {
	interview: InterviewProps;
	assessment: AssessmentProps;
	reminder: ReminderProps;
	submission: SubmissionProps;
};

/** Each template, by name. */
export const TEMPLATES: { [Name in keyof Templates]: Template<Templates[Name]> } = {
	interview,
	assessment,
	reminder,
	submission,
};

/** The email that template `Name` renders. */
export type EmailOf<Name extends keyof Templates> = { template: Name } & Templates[Name];

/**
 * Any email, discriminated by `template`, which decides the rest of its fields.
 *
 * @example
 * { template: "interview", locale: "en", name: "Galal", role: "Backend Engineer", company: "Xhire", link }
 * { template: "reminder", locale: "en", name: "Galal", role: "Backend Engineer", company: "Xhire", link } // error: reminder needs a line
 */
export type EmailProps = { [Name in keyof Templates]: EmailOf<Name> }[keyof Templates];
