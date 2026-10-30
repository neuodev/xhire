/** Renders an email into what a sender needs; sending is the caller's job. */
import { render, toPlainText } from "@react-email/render";
import { type EmailOf, TEMPLATES, type Templates } from "@/templates";

/** Keeps headings' case in the plain text, which html-to-text uppercases by default. */
const TEXT_OPTIONS = {
	selectors: ["h1", "h2", "h3", "h4", "h5", "h6"].map((selector) => ({
		selector,
		options: { uppercase: false },
	})),
};

/** A rendered email, ready for a sender such as `@xhire/api`'s `sendEmail`. */
export type RenderedEmail = { subject: string; html: string; text: string };

/**
 * Renders `email` with the template it names. Generic over `Name`, so TypeScript can match
 * `TEMPLATES[template]` to `email`. Throws on an unknown name, e.g. a stale one from a retried
 * activity.
 *
 * @example
 * const email = await renderEmail({ template: "assessment-invitation", locale: "ar", name, role, company, link });
 * await sendEmail({ token, to, ...email });
 */
export async function renderEmail<Name extends keyof Templates>(
	email: EmailOf<Name>,
): Promise<RenderedEmail> {
	const { template } = email;
	if (!Object.hasOwn(TEMPLATES, template)) throw new Error(`unknown template "${template}"`);
	const { subject, body } = TEMPLATES[template];
	const html = await render(body(email));
	return { subject: subject(email), html, text: toPlainText(html, TEXT_OPTIONS) };
}
