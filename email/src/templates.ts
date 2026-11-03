/** Every template, and the union of the emails they render. A new template is added here. */
import type { ReactElement } from "react";
import { type InvitationProps, invitation } from "@/emails/assessment/invitation";
import { type ReminderProps, reminder } from "@/emails/assessment/reminder";
import { type SubmissionProps, submission } from "@/emails/assessment/submission";
import { type ScreeningInvitationProps, screeningInvitation } from "@/emails/interviews/screening";
import { type TechnicalInvitationProps, technicalInvitation } from "@/emails/interviews/technical";

/**
 * A template's subject and body. `body` builds its own element, e.g.
 * `(props) => <Invitation {...props} />`, since JSX rejects `renderEmail`'s generic props.
 */
export type Template<Props> = {
	subject: (props: Props) => string;
	body: (props: Props) => ReactElement;
};

/** Each template's props, by name: a stage's emails are named for it, e.g. assessment-reminder. */
export type Templates = {
	"screening-invitation": ScreeningInvitationProps;
	"assessment-invitation": InvitationProps;
	"assessment-reminder": ReminderProps;
	"assessment-submission": SubmissionProps;
	"technical-invitation": TechnicalInvitationProps;
};

/** Each template, by name. */
export const TEMPLATES: { [Name in keyof Templates]: Template<Templates[Name]> } = {
	"screening-invitation": screeningInvitation,
	"assessment-invitation": invitation,
	"assessment-reminder": reminder,
	"assessment-submission": submission,
	"technical-invitation": technicalInvitation,
};

/** The email that template `Name` renders. */
export type EmailOf<Name extends keyof Templates> = { template: Name } & Templates[Name];

/**
 * Any email, discriminated by `template`, which decides the rest of its fields.
 *
 * @example
 * { template: "screening-invitation", locale: "en", name: "Galal", role: "Backend Engineer", company: "Xhire", link }
 * { template: "assessment-reminder", locale: "en", name: "Galal", role: "Backend Engineer", company: "Xhire", link } // error: a reminder needs a type
 */
export type EmailProps = { [Name in keyof Templates]: EmailOf<Name> }[keyof Templates];
