import { SAMPLES } from "@test/samples";
import { LOCALES } from "@xhire/common";
import { describe, expect, it } from "vitest";
import type { ReminderLine } from "@/emails/assessment/reminder";
import { fill, MESSAGES } from "@/messages";
import { renderEmail } from "@/render";

/** Each line a reminder is on, its copy under assessment.reminder. */
const LINES: ReminderLine[] = ["start", "submit"];

describe("assessment-reminder", () => {
	it.each(LOCALES.flatMap((locale) => LINES.map((line) => ({ locale, line }))))(
		"reminds the candidate to $line their assessment in $locale",
		async ({ locale, line }) => {
			const email = { ...SAMPLES["assessment-reminder"], locale, line };
			const { subject, body, action } = MESSAGES[locale].assessment.reminder[line];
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
		const reminder = SAMPLES["assessment-reminder"];
		const { text } = await renderEmail(reminder);
		expect(text).toContain(reminder.link);
	});
});
