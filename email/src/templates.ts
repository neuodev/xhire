/** Every template, and the union of the emails they render. A new template is added here. */
import type { ReactElement } from "react";
import { type HelloProps, hello } from "@/emails/hello";
import { type InterviewProps, interview } from "@/emails/interview";

/**
 * A template's subject and body. `body` builds its own element, e.g.
 * `(props) => <Hello {...props} />`, since JSX rejects `renderEmail`'s generic props.
 */
export type Template<Props> = {
	subject: (props: Props) => string;
	body: (props: Props) => ReactElement;
};

/** Each template's props, by name. */
export type Templates = {
	hello: HelloProps;
	interview: InterviewProps;
};

/** Each template, by name. */
export const TEMPLATES: { [Name in keyof Templates]: Template<Templates[Name]> } = {
	hello,
	interview,
};

/** The email that template `Name` renders. */
export type EmailOf<Name extends keyof Templates> = { template: Name } & Templates[Name];

/**
 * Any email, discriminated by `template`, which decides the rest of its fields.
 *
 * @example
 * { template: "hello", locale: "ar", name: "سارة" }
 * { template: "interview", locale: "en", name: "Sara", link: "https://xhire.net/c/applications/1/interview" }
 * { template: "hello", locale: "en", name: "Sara", link } // error: hello takes no link
 */
export type EmailProps = { [Name in keyof Templates]: EmailOf<Name> }[keyof Templates];
