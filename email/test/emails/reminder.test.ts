import { SAMPLES } from "@test/samples";
import { LOCALES } from "@xhire/common";
import { describe, expect, it } from "vitest";
import { fill, MESSAGES } from "@/messages";
import { renderEmail } from "@/render";

/** Each line, with the copy its reminder is written in. */
const LINES = [
	{ line: "start", copy: "startReminder" },
	{ line: "submit", copy: "submitReminder" },
] as const;

describe("reminder", () => {
	it.each(LOCALES.flatMap((locale) => LINES.map((line) => ({ locale, ...line }))))(
		"reminds the candidate to $line their assessment in $locale",
		async ({ locale, line, copy }) => {
			const email = { ...SAMPLES.reminder, locale, line };
			const { subject, body, action } = MESSAGES[locale][copy];
			const rendered = await renderEmail(email);
			expect(rendered.subject).toBe(fill(subject, email));
			// The plain text, as the HTML escapes apostrophes ("isn't").
			expect(rendered.text).toContain(fill(subject, email));
			expect(rendered.text).toContain(fill(body, email));
			expect(rendered.html).toContain(`href="${email.link}"`);
			expect(rendered.html).toContain(action);
		},
	);

	it("keeps the link in the plain text, for clients that show no button", async () => {
		const { text } = await renderEmail(SAMPLES.reminder);
		expect(text).toContain(SAMPLES.reminder.link);
	});
});
