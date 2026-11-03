import { SAMPLES } from "@test/samples";
import { LOCALES } from "@xhire/common";
import { describe, expect, it } from "vitest";
import type { ReminderType } from "@/emails/assessment/reminder";
import { fill, MESSAGES } from "@/messages";
import { renderEmail } from "@/render";

/** Each type of reminder, its copy under assessment.reminder. */
const TYPES: ReminderType[] = ["start", "submit"];

describe("assessment-reminder", () => {
	it.each(LOCALES.flatMap((locale) => TYPES.map((type) => ({ locale, type }))))(
		"reminds the candidate to $type their assessment in $locale",
		async ({ locale, type }) => {
			const email = { ...SAMPLES["assessment-reminder"], locale, type };
			const { subject, body, action } = MESSAGES[locale].assessment.reminder[type];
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
