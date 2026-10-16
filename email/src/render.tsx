/** Renders a template into what a sender needs; sending is the caller's job. */
import { render, toPlainText } from "@react-email/render";
import type { ReactElement } from "react";

/** Keeps headings' case in the plain text, which html-to-text uppercases by default. */
const TEXT_OPTIONS = {
	selectors: ["h1", "h2", "h3", "h4", "h5", "h6"].map((selector) => ({
		selector,
		options: { uppercase: false },
	})),
};

/** An email: its subject and body, drawn from the same props. */
export type Template<Props> = {
	subject: (props: Props) => string;
	Body: (props: Props) => ReactElement;
};

/** A rendered email, ready for a sender such as `@xhire/api`'s Resend client. */
export type RenderedEmail = { subject: string; html: string; text: string };

/**
 * Renders `template` with `props`.
 *
 * @example
 * const email = await renderEmail(hello, { locale: "ar", name: "سارة" });
 * await resend.send({ to, idempotencyKey, ...email });
 */
export async function renderEmail<Props extends object>(
	{ subject, Body }: Template<Props>,
	props: Props,
): Promise<RenderedEmail> {
	const html = await render(<Body {...props} />);
	return { subject: subject(props), html, text: toPlainText(html, TEXT_OPTIONS) };
}
