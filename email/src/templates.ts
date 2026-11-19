/** Every template, and the union of the emails they render. A new template is added here. */
import type { ReactElement } from "react";
import type { CodeProps } from "@/components/code";
import { type InvitationProps, invitation } from "@/emails/assessment/invitation";
import { type ReminderProps, reminder } from "@/emails/assessment/reminder";
import { type SubmissionProps, submission } from "@/emails/assessment/submission";
import { login } from "@/emails/auth/login";
import { reset } from "@/emails/auth/reset";
import { verify } from "@/emails/auth/verify";
import { type CompanyInvitationProps, companyInvitation } from "@/emails/companies/invitation";
import { type ContactMessageProps, contactMessage } from "@/emails/contact/message";
import { type InterviewInvitationProps, interviewInvitation } from "@/emails/interviews/invitation";
import { type InterviewReminderProps, interviewReminder } from "@/emails/interviews/reminder";

/**
 * A template's subject and body. `body` builds its own element, e.g.
 * `(props) => <Invitation {...props} />`, since JSX rejects `renderEmail`'s generic props.
 */
export type Template<Props> = {
	subject: (props: Props) => string;
	body: (props: Props) => ReactElement;
};

/**
 * Each template's props, by name: a stage's emails are named for it, e.g. assessment-reminder, and
 * a code's for what it proves, e.g. auth-reset-password.
 */
export type Templates = {
	"interview-invitation": InterviewInvitationProps;
	"interview-reminder": InterviewReminderProps;
	"assessment-invitation": InvitationProps;
	"assessment-reminder": ReminderProps;
	"assessment-submission": SubmissionProps;
	"auth-verify-email": CodeProps;
	"auth-login": CodeProps;
	"auth-reset-password": CodeProps;
	"company-invitation": CompanyInvitationProps;
	"contact-message": ContactMessageProps;
};

/** Each template, by name. */
export const TEMPLATES: { [Name in keyof Templates]: Template<Templates[Name]> } = {
	"interview-invitation": interviewInvitation,
	"interview-reminder": interviewReminder,
	"assessment-invitation": invitation,
	"assessment-reminder": reminder,
	"assessment-submission": submission,
	"auth-verify-email": verify,
	"auth-login": login,
	"auth-reset-password": reset,
	"company-invitation": companyInvitation,
	"contact-message": contactMessage,
};

/** The email that template `Name` renders. */
export type EmailOf<Name extends keyof Templates> = { template: Name } & Templates[Name];

/**
 * Any email, discriminated by `template`, which decides the rest of its fields.
 *
 * @example
 * { template: "interview-invitation", kind: "screening", locale: "en", name: "Galal", role: "Backend Engineer", company: "Xhire", link }
 * { template: "assessment-reminder", locale: "en", name: "Galal", role: "Backend Engineer", company: "Xhire", link } // error: a reminder needs a type
 */
export type EmailProps = { [Name in keyof Templates]: EmailOf<Name> }[keyof Templates];
